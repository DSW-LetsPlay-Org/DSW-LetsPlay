const fs = require("node:fs");
const path = require("node:path");

const DEFAULT_LOG_DIR = path.join(__dirname, "../../logs");
const DEFAULT_MAX_LOG_BYTES = 5 * 1024 * 1024;
const ERROR_LOG_FILENAME = "error.log";

/**
 * Formats an Error or unknown thrown value into a structured JSON log record.
 *
 * @param {unknown} error - Thrown error or value.
 * @param {object} [context] - Request or process metadata.
 * @returns {object} Serializable log record.
 */
function buildErrorRecord(error, context = {}) {
    const isError = error instanceof Error;
    return {
        timestamp: new Date().toISOString(),
        level: context.level || "error",
        message: isError ? error.message : String(error),
        code: isError && error.code ? String(error.code) : undefined,
        status: typeof context.status === "number" ? context.status : undefined,
        method: context.method || undefined,
        path: context.path || undefined,
        userId: context.userId || undefined,
        event: context.event || undefined,
        stack: isError && error.stack ? error.stack : undefined
    };
}

/**
 * Rotates error.log -> error.log.1 when the active log file reaches maxLogFileBytes.
 *
 * @param {string} logFilePath - Active log file path.
 * @param {number} maxLogFileBytes - Maximum byte size before rotation.
 */
function rotateIfNeeded(logFilePath, maxLogFileBytes) {
    if (!fs.existsSync(logFilePath)) {
        return;
    }
    const { size } = fs.statSync(logFilePath);
    if (size >= maxLogFileBytes) {
        const rotatedPath = `${logFilePath}.1`;
        if (fs.existsSync(rotatedPath)) {
            fs.unlinkSync(rotatedPath);
        }
        fs.renameSync(logFilePath, rotatedPath);
    }
}

/**
 * Creates a lightweight JSON-lines (NDJSON) error logger with automatic size rotation.
 *
 * @param {{ logDir?: string, maxLogFileBytes?: number, silentConsole?: boolean }} [options]
 * @returns {{
 *   logFilePath: string,
 *   logError: (error: unknown, context?: object) => object,
 *   logProcessFatal: (event: string, error: unknown) => object
 * }} Logger instance.
 */
function createErrorLogger({
    logDir = process.env.LOG_DIR || DEFAULT_LOG_DIR,
    maxLogFileBytes = DEFAULT_MAX_LOG_BYTES,
    silentConsole = false
} = {}) {
    const resolvedDir = path.resolve(logDir);
    const logFilePath = path.join(resolvedDir, ERROR_LOG_FILENAME);

    function writeRecord(record) {
        try {
            fs.mkdirSync(resolvedDir, { recursive: true });
            rotateIfNeeded(logFilePath, maxLogFileBytes);
            fs.appendFileSync(logFilePath, `${JSON.stringify(record)}\n`, "utf8");
        } catch (fsError) {
            if (!silentConsole) {
                console.error("Failed to write error log file:", fsError);
            }
        }
    }

    function logError(error, context = {}) {
        const record = buildErrorRecord(error, context);
        if (!silentConsole) {
            console.error(`[${record.timestamp}] ${record.method || "APP"} ${record.path || ""} -> ${record.message}`);
        }
        writeRecord(record);
        return record;
    }

    function logProcessFatal(event, error) {
        return logError(error, { level: "fatal", event });
    }

    return {
        logFilePath,
        logError,
        logProcessFatal
    };
}

module.exports = {
    createErrorLogger,
    buildErrorRecord
};
