import { useCallback, useEffect, useState } from "react";
import { fetchReceivedReports } from "../services/reportService.js";

/**
 * Loads the reports received by the signed-in account for the Settings view.
 *
 * @returns {{
 *   reports: Array<Object>,
 *   isLoading: boolean,
 *   hasError: boolean,
 *   errorStatus: number|null,
 *   reload: Function
 * }} Received reports as returned by the API and their loading state.
 * @example
 * const received = useReceivedReports();
 */
export function useReceivedReports() {
    const [reports, setReports] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [hasError, setHasError] = useState(false);
    const [errorStatus, setErrorStatus] = useState(null);
    const [reloadTick, setReloadTick] = useState(0);

    useEffect(() => {
        const controller = new AbortController();

        async function loadReceivedReports() {
            setIsLoading(true);
            setHasError(false);
            setErrorStatus(null);

            try {
                setReports(await fetchReceivedReports({ signal: controller.signal }));
            } catch (error) {
                if (error.name === "AbortError") {
                    return;
                }
                setHasError(true);
                setErrorStatus(error.status ?? null);
                setReports([]);
            } finally {
                if (!controller.signal.aborted) {
                    setIsLoading(false);
                }
            }
        }

        loadReceivedReports();

        return () => controller.abort();
    }, [reloadTick]);

    const reload = useCallback(() => {
        setReloadTick((previous) => previous + 1);
    }, []);

    return { reports, isLoading, hasError, errorStatus, reload };
}
