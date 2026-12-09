import { useCallback, useEffect, useState } from "react";
import { fetchPriorityReports, PRIORITY_CONTENT_TYPES } from "../services/reportService.js";

/**
 * Normalizes a ranked priority item from the API into the shape used by the panel.
 *
 * @param {Object} raw - Raw priority item from the API.
 * @returns {Object} Normalized priority group.
 */
function normalizePriorityGroup(raw) {
    const contentType = raw?.content_type ?? PRIORITY_CONTENT_TYPES.POST;
    const reportedContentId = String(raw?.id_reported_content ?? "");

    return {
        id: `${contentType}:${reportedContentId}`,
        contentType,
        reportedContentId,
        reportCount: Number(raw?.report_count ?? 0),
        distinctReporterCount: Number(raw?.distinct_reporter_count ?? 0),
        autoModCount: Number(raw?.auto_mod_count ?? 0),
        lastReportedAt: raw?.last_reported_at ?? null,
        reportIds: Array.isArray(raw?.report_ids) ? raw.report_ids.map(String) : [],
        contentAuthor: raw?.content_author ?? "",
        contentPreview: raw?.reported_content_preview ?? "",
        contentStatus: raw?.reported_content_status ?? "UNKNOWN",
    };
}

/**
 * Loads the most reported accounts and posts in parallel for the priority tab.
 *
 * @param {Object} params - Hook parameters.
 * @param {boolean} params.enabled - Whether the priority ranking must be loaded.
 * @returns {{
 *   accounts: Array<Object>,
 *   posts: Array<Object>,
 *   isLoading: boolean,
 *   hasError: boolean,
 *   errorMessage: string,
 *   reload: Function
 * }} Ranked priority groups and their loading state.
 * @example
 * const priority = usePriorityReports({ enabled: activeTab === "priority" });
 */
export function usePriorityReports({ enabled }) {
    const [accounts, setAccounts] = useState([]);
    const [posts, setPosts] = useState([]);
    const [isLoading, setIsLoading] = useState(false);
    const [hasError, setHasError] = useState(false);
    const [errorMessage, setErrorMessage] = useState("");
    const [reloadTick, setReloadTick] = useState(0);

    useEffect(() => {
        if (!enabled) {
            return undefined;
        }

        const controller = new AbortController();

        async function loadPriorityReports() {
            setIsLoading(true);
            setHasError(false);
            setErrorMessage("");

            try {
                const [rawAccounts, rawPosts] = await Promise.all([
                    fetchPriorityReports(
                        { contentType: PRIORITY_CONTENT_TYPES.USER },
                        { signal: controller.signal }
                    ),
                    fetchPriorityReports(
                        { contentType: PRIORITY_CONTENT_TYPES.POST },
                        { signal: controller.signal }
                    ),
                ]);
                setAccounts(rawAccounts.map(normalizePriorityGroup));
                setPosts(rawPosts.map(normalizePriorityGroup));
            } catch (error) {
                if (error.name === "AbortError") {
                    return;
                }
                setHasError(true);
                setErrorMessage(error.message || "");
                setAccounts([]);
                setPosts([]);
            } finally {
                if (!controller.signal.aborted) {
                    setIsLoading(false);
                }
            }
        }

        loadPriorityReports();

        return () => controller.abort();
    }, [enabled, reloadTick]);

    const reload = useCallback(() => {
        setReloadTick((previous) => previous + 1);
    }, []);

    return { accounts, posts, isLoading, hasError, errorMessage, reload };
}
