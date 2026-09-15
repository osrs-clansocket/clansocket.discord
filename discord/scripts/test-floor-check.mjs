import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

const ROOT = join(fileURLToPath(new URL("../", import.meta.url)));
const REPORT = join(ROOT, ".lint-reports", "test.json");

const MIN_PASSING_TESTS = 0;

if (!existsSync(REPORT)) {
    console.error("test-floor-check: .lint-reports/test.json missing — test step did not run or was skipped");
    process.exit(1);
}

let report;
try {
    report = JSON.parse(readFileSync(REPORT, "utf8"));
} catch (err) {
    console.error(`test-floor-check: could not parse test.json: ${err.message}`);
    process.exit(1);
}

const passed = report.numPassedTests ?? 0;
const failed = report.numFailedTests ?? 0;
const total = report.numTotalTests ?? 0;

if (failed > 0) {
    console.error(`test-floor-check: ${failed} test failures — test step must be green first`);
    process.exit(1);
}

if (passed < MIN_PASSING_TESTS) {
    console.error(
        `test-floor-check: ${passed} passing tests (total ${total}), floor is ${MIN_PASSING_TESTS}. Test coverage regressed — restore deleted tests or lower the floor with deliberate intent.`,
    );
    process.exit(1);
}

console.log(`test-floor-check: ${passed} passing >= ${MIN_PASSING_TESTS} floor`);
