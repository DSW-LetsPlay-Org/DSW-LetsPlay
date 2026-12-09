import { useCallback, useEffect, useState } from "react";
import { fetchPendingAppeals } from "../services/reportService.js";

/**
 * Loads the pending appeals for the moderation panel tab.
 *
 * @param {Object} params - Hook parameters.
 * @param {boolean} params.enabled - Whether the appeals must be loaded.
 * @returns {{
 *   appeals: Array<Object>,
 *   isLoading: boolean,
 *   hasError: boolean,
 *   errorMessage: string,
 *   reload: Function
 * }} Pending appeals and their loading state.
 * @example
 * const appeals = useModerationAppeals({ enabled: activeTab === "appeals" });
 */
export function useModerationAppeals({ enabled }) {
    const [appeals, setAppeals] = useState([]);
    const [isLoading, setIsLoading] = useState(false);
    const [hasError, setHasError] = useState(false);
    const [errorMessage, setErrorMessage] = useState("");
    const [reloadTick, setReloadTick] = useState(0);

    useEffect(() => {
        if (!enabled) {
            return undefined;
        }

        const controller = new AbortController();

        async function loadAppeals() {
            setIsLoading(true);
            setHasError(false);
            setErrorMessage("");

            try {
                setAppeals(await fetchPendingAppeals({ signal: controller.signal }));
            } catch (error) {
                if (error.name === "AbortError") {
                    return;
                }
                setHasError(true);
                setErrorMessage(error.message || "");
                setAppeals([]);
            } finally {
                if (!controller.signal.aborted) {
                    setIsLoading(false);
                }
            }
        }

        loadAppeals();

        return () => controller.abort();
    }, [enabled, reloadTick]);

    const reload = useCallback(() => {
        setReloadTick((previous) => previous + 1);
    }, []);

    return { appeals, isLoading, hasError, errorMessage, reload };
}
