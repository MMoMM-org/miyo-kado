/**
 * Shared fixture key ref for tests (spec 011, ADR-2).
 *
 * Every ApiKeyConfig fixture needs a well-formed `ref`; one constant keeps the
 * literal in a single place instead of repeating it across core, MCP and
 * settings tests.
 */

/** A well-formed key ref (`k_` + 12 lowercase base36 chars) for fixtures. */
export const TEST_KEY_REF = 'k_testkeyref00';
