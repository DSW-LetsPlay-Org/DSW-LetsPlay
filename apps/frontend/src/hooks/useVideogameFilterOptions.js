import { useEffect, useState } from "react";
import { fetchVideogameFilters } from "../services/videogameService.js";

const EMPTY_OPTIONS = Object.freeze({ genres: [], platforms: [] });

const INITIAL_STATE = Object.freeze({
    options: EMPTY_OPTIONS,
    isLoading: false,
    hasError: false
});

/**
 * Loads the genres and platforms available in the public videogame catalog.
 *
 * @param {Object} options - Hook options.
 * @param {boolean} options.enabled - Whether the options should be requested.
 * @returns {{
 *   genres: Array<string>,
 *   platforms: Array<string>,
 *   isLoading: boolean,
 *   hasError: boolean
 * }} Filter options and their loading state.
 * @example
 * const filterOptions = useVideogameFilterOptions({ enabled: Boolean(currentUser) });
 */
export function useVideogameFilterOptions({ enabled }) {
    const [state, setState] = useState(INITIAL_STATE);

    useEffect(() => {
        if (!enabled) {
            return undefined;
        }

        const controller = new AbortController();
        async function loadOptions() {
            setState((previous) => ({ ...previous, isLoading: true, hasError: false }));
            try {
                const data = await fetchVideogameFilters({ signal: controller.signal });
                if (!controller.signal.aborted) {
                    setState({
                        options: { genres: data.genres, platforms: data.platforms },
                        isLoading: false,
                        hasError: false
                    });
                }
            } catch (error) {
                if (error.name !== "AbortError" && !controller.signal.aborted) {
                    setState({
                        options: EMPTY_OPTIONS,
                        isLoading: false,
                        hasError: true
                    });
                }
            }
        }

        loadOptions();
        return () => controller.abort();
    }, [enabled]);

    return {
        genres: state.options.genres,
        platforms: state.options.platforms,
        isLoading: state.isLoading,
        hasError: state.hasError
    };
}
