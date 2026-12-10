/**
 * KadoPlugin — Obsidian MCP Gateway plugin entry point.
 * Wires together ConfigManager, all adapters, OperationRouter, permission
 * chain, and KadoMcpServer.  Manages plugin lifecycle.
 */

import {Plugin} from 'obsidian';
import {KadoSettingsTab} from './settings/SettingsTab';
import type {SettingsHost} from './settings/bindings';
import {registerKadoIcon} from './settings/kado-icon';
import type {KadoConfig, ServerConfig} from './types/canonical';
import {ConfigManager} from './core/config-manager';
import {KadoMcpServer} from './mcp/server';
import {kadoLog, kadoError, setDebugLogging} from './core/logger';
import {registerTools} from './mcp/tools';
import {createDefaultGateChain} from './core/permission-chain';
import {createOperationRouter} from './core/operation-router';
import {createNoteAdapter} from './obsidian/note-adapter';
import {ensureParentFolder} from './obsidian/ensure-parent-folder';
import {createFrontmatterAdapter} from './obsidian/frontmatter-adapter';
import {createFileAdapter} from './obsidian/file-adapter';
import {createInlineFieldAdapter} from './obsidian/inline-field-adapter';
import {createSearchAdapter} from './obsidian/search-adapter';
import {
	createNoteDeleteAdapter,
	createFileDeleteAdapter,
	createFrontmatterDeleteAdapter,
	createFolderDeleteAdapter,
} from './obsidian/delete-adapter';
import {createRenameAdapter} from './obsidian/rename-adapter';
import {LinkGraphIndex} from './obsidian/link-graph-index';
import {createGraphAdapter} from './obsidian/graph-adapter';
import {createNoteTagSource} from './obsidian/note-tag-source';
import {getAlwaysUpdateLinks} from './obsidian/vault-config';
import {RenameRiskModal} from './settings/components/RenameRiskModal';
import {AuditLogger} from './core/audit-logger';
import {StatusBar} from './ui/StatusBar';

/** Reject paths with traversal or absolute path components to prevent log injection. */
function sanitizePath(raw: string): string {
	if (raw.includes('..') || raw.startsWith('/') || raw.startsWith('\\')) {
		return '';
	}
	return raw;
}

export default class KadoPlugin extends Plugin implements SettingsHost {
	settings!: KadoConfig;
	configManager!: ConfigManager;
	mcpServer!: KadoMcpServer;
	private auditLogger!: AuditLogger;
	private settingsTab!: KadoSettingsTab;
	private statusBar?: StatusBar;

	/** Resolve the audit log path relative to the vault root. */
	private get resolvedAuditLogPath(): string {
		const audit = this.configManager.getConfig().audit;
		const dir = sanitizePath(audit.logDirectory) || 'logs';
		const file = sanitizePath(audit.logFileName) || 'kado-audit.log';
		return `${dir}/${file}`;
	}

	async onload(): Promise<void> {
		this.configManager = new ConfigManager(
			this.loadData.bind(this),
			this.saveData.bind(this),
		);
		await this.configManager.load();
		this.settings = this.configManager.getConfig();
		setDebugLogging(this.settings.debugLogging);

		// Status-bar indicator: ambient visibility into external MCP access.
		// Created before the server starts so tool-call activity is never missed.
		this.statusBar = new StatusBar({
			plugin: {
				addStatusBarItem: () => this.addStatusBarItem(),
				registerDomEvent: (el, type, cb) => this.registerDomEvent(el, type, cb),
			},
			openSettings: () => this.openSettings(),
		});

		// Link graph index: built from Obsidian's resolved/unresolved link maps.
		// Rebuilt on the metadataCache 'resolved' event (fires after link resolution
		// settles) and once layout is ready. registerEvent auto-cleans on unload.
		const linkGraphIndex = new LinkGraphIndex(this.app.metadataCache);
		this.app.workspace.onLayoutReady(() => linkGraphIndex.buildFull());
		this.registerEvent(this.app.metadataCache.on('resolved', () => linkGraphIndex.buildFull()));

		const registry = {
			note: createNoteAdapter(this.app),
			frontmatter: createFrontmatterAdapter(this.app),
			file: createFileAdapter(this.app),
			'dataview-inline-field': createInlineFieldAdapter(this.app),
			search: createSearchAdapter(this.app),
			deleteAdapters: {
				note: createNoteDeleteAdapter(this.app),
				file: createFileDeleteAdapter(this.app),
				frontmatter: createFrontmatterDeleteAdapter(this.app),
				folder: createFolderDeleteAdapter(this.app),
			},
			rename: createRenameAdapter(this.app),
			graph: createGraphAdapter(linkGraphIndex, () => this.app.vault.getMarkdownFiles().map((f) => f.path)),
		};

		const router = createOperationRouter(registry);
		const gates = createDefaultGateChain();
		const getFileMtime = (path: string): number | undefined =>
			this.app.vault.getFileByPath(path)?.stat.mtime;
		const tagSource = createNoteTagSource(this.app);

		const auditConfig = this.configManager.getConfig().audit;
		let writeChain = Promise.resolve();
		const adapter = this.app.vault.adapter;
		this.auditLogger = new AuditLogger(auditConfig, {
			write: (line: string) => {
				const logPath = this.resolvedAuditLogPath;
				writeChain = writeChain.then(async () => {
					// Ensure the log directory exists before writing (shared mkdir -p helper)
					await ensureParentFolder(this.app, logPath);
					// Append-only write (H5): use adapter.append when the file
					// exists to avoid a per-call read-modify-write cycle. Fall
					// back to write() for fresh-file creation or empty-string
					// rotation markers.
					if (line === '') {
						await adapter.write(logPath, '');
						return;
					}
					const existed = await adapter.exists(logPath);
					if (existed) {
						await adapter.append(logPath, line);
					} else {
						await adapter.write(logPath, line);
					}
				}).catch(err => kadoError('audit write failed', {error: String(err)}));
				return writeChain;
			},
			getSize: (): Promise<number> => {
				const sizePromise = writeChain.then(async () => {
					return (await adapter.stat(this.resolvedAuditLogPath))?.size ?? 0;
				});
				writeChain = sizePromise.then(() => {}).catch(err => kadoError('audit getSize failed', {error: String(err)}));
				return sizePromise.catch(() => 0);
			},
			exists: (path: string) => {
				const existsPromise = writeChain.then(async () => {
					const stat = await adapter.stat(path);
					return stat !== null;
				});
				writeChain = existsPromise.then(() => {}).catch(err => kadoError('audit exists failed', {error: String(err)}));
				return existsPromise.catch(() => false);
			},
			rename: (from: string, to: string) => {
				writeChain = writeChain.then(() => adapter.rename(from, to))
					.catch(err => kadoError('audit rename failed', {error: String(err)}));
				return writeChain;
			},
			remove: (path: string) => {
				writeChain = writeChain.then(() => adapter.remove(path))
					.catch(err => kadoError('audit remove failed', {error: String(err)}));
				return writeChain;
			},
			getLogPath: () => this.resolvedAuditLogPath,
		});

		this.mcpServer = new KadoMcpServer(
			this.configManager,
			(server) => {
				// Gate kado-rename: only register when renaming won't hit Obsidian's blocking
				// "update links?" modal — i.e. auto-update-links is on, or the user opted in.
				// Re-evaluated each time the server (re)starts.
				const cfg = this.configManager.getConfig();
				const renameToolEnabled = getAlwaysUpdateLinks(this.app) || cfg.renameWhenLinkUpdateOff;
				registerTools(server, {configManager: this.configManager, gates, router, getFileMtime, tagSource, auditLogger: this.auditLogger, onActivity: (evt) => this.handleToolActivity(evt), app: this.app, renameToolEnabled});
			},
			this.manifest.version,
		);
		this.register(() => this.mcpServer.stop());

		if (this.configManager.getConfig().server.enabled) {
			await this.mcpServer.start(this.configManager.getConfig().server);
		}
		this.syncServerStatusBar();
		// The 門 icon must exist before the tab that names it is registered.
		registerKadoIcon();
		this.settingsTab = new KadoSettingsTab(this.app, this);
		this.addSettingTab(this.settingsTab);

		// Warn once, after layout is ready, when renaming is effectively disabled because
		// Obsidian's "Automatically update internal links" is off. Skipped if the user has
		// already opted in or dismissed the warning. onLayoutReady (not layout-ready event)
		// so it also fires when the plugin is enabled after Obsidian has started.
		this.app.workspace.onLayoutReady(() => this.maybeWarnRenameDisabled());

		kadoLog('Plugin loaded', {version: this.manifest.version});
	}

	/**
	 * Reflects an allowed/denied tool call on the status bar, resolving the
	 * key id to its human label (audit log keeps the path-level detail).
	 */
	private handleToolActivity(evt: {keyId: string; decision: 'allowed' | 'denied'; mutating: boolean; gate?: string}): void {
		if (!this.statusBar) return;
		const label = this.configManager.getKeyById(evt.keyId)?.label || 'unknown key';
		if (evt.decision === 'denied') {
			this.statusBar.recordDenied(label, evt.gate);
		} else {
			this.statusBar.recordAllowed(evt.mutating, label);
		}
	}

	/**
	 * Syncs the status bar's resting state to the live server state. Public so
	 * the settings server toggle can refresh it after start/stop.
	 */
	syncServerStatusBar(): void {
		if (!this.statusBar) return;
		const cfg = this.configManager.getConfig();
		if (!cfg.server.enabled) {
			this.statusBar.setStopped();
		} else if (this.mcpServer?.isRunning()) {
			// Only keys that can authenticate count (PRD F4.4: a switched-off key is not listening).
			this.statusBar.setListening({port: cfg.server.port, keyCount: cfg.apiKeys.filter(k => k.enabled).length});
		} else {
			this.statusBar.setError(`port ${cfg.server.port} unavailable`);
		}
	}

	// ── SettingsHost (spec 011): what the settings bindings and definitions use ──

	getConfig(): KadoConfig {
		return this.configManager.getConfig();
	}

	async startServer(server: ServerConfig): Promise<void> {
		await this.mcpServer.start(server);
	}

	async stopServer(): Promise<void> {
		await this.mcpServer.stop();
	}

	isServerRunning(): boolean {
		return this.mcpServer?.isRunning() ?? false;
	}

	/** Obsidian's "Automatically update internal links"; read on every call. */
	alwaysUpdateLinks(): boolean {
		return getAlwaysUpdateLinks(this.app);
	}

	/** Swaps in an imported config and keeps `settings` pointing at it (defect 5). Does not save. */
	replaceConfig(config: KadoConfig): void {
		this.configManager.replaceConfig(config);
		this.settings = this.configManager.getConfig();
	}

	/**
	 * Opens Kado's own tab in the Obsidian settings modal: the status-bar click
	 * target, and the way back to the tab after a key page was deleted
	 * (Obsidian has no public navigation API for settings pages).
	 */
	openSettings(): void {
		const setting = (this.app as unknown as {setting?: {open: () => void; openTabById: (id: string) => void}}).setting;
		setting?.open();
		setting?.openTabById(this.manifest.id);
	}

	/** Shows the rename-disabled warning modal when auto-update-links is off and not yet acknowledged. */
	private maybeWarnRenameDisabled(): void {
		const cfg = this.configManager.getConfig();
		if (getAlwaysUpdateLinks(this.app)) return;        // renaming works silently — nothing to warn about
		if (cfg.renameWhenLinkUpdateOff) return;            // already opted in
		if (cfg.renameWarningAcknowledged) return;          // already seen and dismissed
		new RenameRiskModal(this.app, {
			title: 'Kado rename is disabled',
			confirmLabel: 'Enable rename anyway',
			dismissLabel: "Don't show again",
			onConfirm: () => {
				cfg.renameWhenLinkUpdateOff = true;
				cfg.renameWarningAcknowledged = true;
				void this.saveSettings();
			},
			onDismiss: () => {
				cfg.renameWarningAcknowledged = true;
				void this.saveSettings();
			},
		}).open();
	}

	onunload(): void {
		// Flush any pending audit entries to disk before teardown (H5).
		// Best-effort — Obsidian does not strictly await onunload, so forced
		// kills may still lose the final buffer window.
		void this.auditLogger?.flush();
		// Explicitly stop the MCP server so a subsequent onload() can rebind the port.
		// The registered cleanup callback also calls stop(), but during a hot-reload
		// the timing may allow the new onload() to race against it.
		void this.mcpServer?.stop();
		// Cancel any pending status-bar pulse timer (the element itself is removed
		// automatically by Obsidian on unload).
		this.statusBar?.dispose();
		kadoLog('Plugin unloaded');
	}

	/**
	 * Called by Obsidian when plugin files change on disk (hot-reload).
	 * Re-reads config and rebuilds the settings definitions (ADR-5: update(), never display()).
	 */
	async onExternalSettingsChange(): Promise<void> {
		await this.loadSettings();
		this.settingsTab?.update();
	}

	/** Reload settings from storage and sync to this.settings. */
	async loadSettings(): Promise<void> {
		await this.configManager.load();
		this.settings = this.configManager.getConfig();
	}

	/** Persist current settings via ConfigManager and sync AuditLogger + logger config. */
	async saveSettings(): Promise<void> {
		await this.configManager.save();
		const cfg = this.configManager.getConfig();
		this.auditLogger?.updateConfig(cfg.audit);
		setDebugLogging(cfg.debugLogging);
	}
}
