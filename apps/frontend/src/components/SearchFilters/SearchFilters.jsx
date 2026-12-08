import { useCallback, useEffect, useId, useRef, useState } from "react";
import {
    EMPTY_SEARCH_FILTERS,
    countActiveFilters,
    toggleSelectedValue
} from "../../data/searchFilters.js";
import { useTranslation } from "../../hooks/useTranslation.js";
import "./SearchFilters.css";

/**
 * Renders one labelled group of selectable filter pills.
 *
 * @param {Object} props - Component props.
 * @param {string} props.id - Identifier of the group label.
 * @param {string} props.label - Group label.
 * @param {Array<{value: string, label: string}>} props.options - Pill options.
 * @param {Array<string>|string} props.selectedValues - Selected value or values.
 * @param {boolean} [props.isMulti=false] - Whether several values can be selected.
 * @param {Function} props.onSelect - Called with the next selection.
 * @returns {JSX.Element} Rendered pill group.
 */
function FilterPillGroup({ id, label, options, selectedValues, isMulti = false, onSelect }) {
    const selected = Array.isArray(selectedValues) ? selectedValues : [selectedValues];

    function handleSelect(option) {
        if (!isMulti) {
            onSelect(option.value);
            return;
        }
        if (option.value === "") {
            onSelect([]);
            return;
        }
        onSelect(toggleSelectedValue(selected, option.value));
    }

    return (
        <div className="search-filters-group">
            <span id={id} className="search-filters-group-label">
                {label}
            </span>
            <div className="search-filters-pills" role="group" aria-labelledby={id}>
                {options.map((option) => {
                    const isActive = isMulti && option.value === ""
                        ? selected.length === 0
                        : selected.includes(option.value);
                    return (
                        <button
                            key={option.value || "all"}
                            type="button"
                            className={
                                isActive
                                    ? "search-filters-pill search-filters-pill--active"
                                    : "search-filters-pill"
                            }
                            aria-pressed={isActive}
                            onClick={() => handleSelect(option)}
                        >
                            {option.label}
                        </button>
                    );
                })}
            </div>
        </div>
    );
}

/**
 * Builds the visibility options of profiles or communities.
 *
 * @param {Function} translate - Translation function.
 * @param {string} kind - "profiles" or "communities".
 * @returns {Array<{value: string, label: string}>} Visibility options.
 */
function buildVisibilityOptions(translate, kind) {
    return [
        { value: "all", label: translate(`search.filters.${kind}.all`) },
        { value: "public", label: translate(`search.filters.${kind}.public`) },
        { value: "private", label: translate(`search.filters.${kind}.private`) }
    ];
}

/**
 * Renders the videogame genre and platform filters.
 *
 * @param {Object} props - Component props.
 * @param {string} props.idPrefix - Prefix for generated ids.
 * @param {Function} props.translate - Translation function.
 * @param {Array<string>} props.genres - Available genres.
 * @param {Array<string>} props.platforms - Available platforms.
 * @param {boolean} props.isLoading - Whether the options are loading.
 * @param {boolean} props.hasError - Whether the options failed to load.
 * @param {Object} props.filters - Active filters.
 * @param {Function} props.onFilterChange - Called with a filter key and value.
 * @returns {JSX.Element} Rendered videogame filter section.
 */
function GamesFilterSection({
    idPrefix,
    translate,
    genres,
    platforms,
    isLoading,
    hasError,
    filters,
    onFilterChange
}) {
    const genreOptions = [
        { value: "", label: translate("search.filters.allGenres") },
        ...genres.map((genre) => ({ value: genre, label: genre }))
    ];
    const platformOptions = [
        { value: "", label: translate("search.filters.allPlatforms") },
        ...platforms.map((platform) => ({ value: platform, label: platform }))
    ];

    return (
        <div className="search-filters-section">
            <p className="search-filters-section-title">
                {translate("search.filters.sections.games")}
            </p>
            {isLoading && (
                <p className="search-filters-status" role="status">
                    {translate("search.filters.loadingOptions")}
                </p>
            )}
            {!isLoading && hasError && (
                <p className="search-filters-status" role="alert">
                    {translate("search.filters.optionsError")}
                </p>
            )}
            {!isLoading && !hasError && (
                <>
                    <FilterPillGroup
                        id={`${idPrefix}-genre`}
                        label={translate("search.filters.genre")}
                        options={genreOptions}
                        selectedValues={filters.genres}
                        isMulti
                        onSelect={(value) => onFilterChange("genres", value)}
                    />
                    <FilterPillGroup
                        id={`${idPrefix}-platform`}
                        label={translate("search.filters.platform")}
                        options={platformOptions}
                        selectedValues={filters.platforms}
                        isMulti
                        onSelect={(value) => onFilterChange("platforms", value)}
                    />
                </>
            )}
        </div>
    );
}

/**
 * Renders one visibility filter section.
 *
 * @param {Object} props - Component props.
 * @param {string} props.idPrefix - Prefix for generated ids.
 * @param {Function} props.translate - Translation function.
 * @param {string} props.title - Section title.
 * @param {string} props.label - Group label.
 * @param {string} props.kind - "profiles" or "communities".
 * @param {string} props.value - Selected visibility.
 * @param {Function} props.onSelect - Called with the selected visibility.
 * @returns {JSX.Element} Rendered visibility section.
 */
function VisibilityFilterSection({ idPrefix, translate, title, label, kind, value, onSelect }) {
    return (
        <div className="search-filters-section">
            <p className="search-filters-section-title">{title}</p>
            <FilterPillGroup
                id={`${idPrefix}-${kind}`}
                label={label}
                options={buildVisibilityOptions(translate, kind)}
                selectedValues={value}
                onSelect={onSelect}
            />
        </div>
    );
}

/**
 * Renders the expanded filter menu.
 *
 * @param {Object} props - Component props.
 * @param {string} props.panelId - Identifier of the panel.
 * @param {Function} props.translate - Translation function.
 * @param {Object} props.filters - Active filters.
 * @param {Array<string>} props.genres - Available genres.
 * @param {Array<string>} props.platforms - Available platforms.
 * @param {boolean} props.isLoadingOptions - Whether the options are loading.
 * @param {boolean} props.optionsError - Whether the options failed to load.
 * @param {Function} props.onFilterChange - Called with a filter key and value.
 * @param {Function} props.onClear - Clears every filter.
 * @param {Function} props.onClose - Closes the panel.
 * @returns {JSX.Element} Rendered filter panel.
 */
function FiltersPanel({
    panelId,
    translate,
    filters,
    genres,
    platforms,
    isLoadingOptions,
    optionsError,
    onFilterChange,
    onClear,
    onClose
}) {
    return (
        <div
            id={panelId}
            className="search-filters-panel"
            role="group"
            aria-label={translate("search.filters.panelLabel")}
        >
            <GamesFilterSection
                idPrefix={panelId}
                translate={translate}
                genres={genres}
                platforms={platforms}
                isLoading={isLoadingOptions}
                hasError={optionsError}
                filters={filters}
                onFilterChange={onFilterChange}
            />
            <VisibilityFilterSection
                idPrefix={panelId}
                translate={translate}
                title={translate("search.filters.sections.users")}
                label={translate("search.filters.accountVisibility")}
                kind="profiles"
                value={filters.accountVisibility}
                onSelect={(value) => onFilterChange("accountVisibility", value)}
            />
            <VisibilityFilterSection
                idPrefix={panelId}
                translate={translate}
                title={translate("search.filters.sections.communities")}
                label={translate("search.filters.communityVisibility")}
                kind="communities"
                value={filters.communityVisibility}
                onSelect={(value) => onFilterChange("communityVisibility", value)}
            />
            <div className="search-filters-footer">
                <button type="button" className="search-filters-clear" onClick={onClear}>
                    {translate("search.filters.clear")}
                </button>
                <button type="button" className="search-filters-apply" onClick={onClose}>
                    {translate("search.filters.apply")}
                </button>
            </div>
        </div>
    );
}

/**
 * Renders the "Filtros" combo box and its expandable pill menu.
 *
 * @param {Object} props - Component props.
 * @param {string} props.language - Active UI language code.
 * @param {Object} [props.filters] - Active filters.
 * @param {{genres: Array<string>, platforms: Array<string>}} [props.options] - Filter options.
 * @param {boolean} [props.isLoadingOptions] - Whether the options are loading.
 * @param {boolean} [props.optionsError] - Whether the options failed to load.
 * @param {Function} props.onChange - Called with the next filter set.
 * @param {Function} props.onClear - Clears every filter.
 * @param {Function} [props.onOpenChange] - Called when the menu opens or closes.
 * @param {boolean} [props.open] - Controlled open state; omit to let the component own it.
 * @param {string} [props.variant] - "panel" or "page".
 * @returns {JSX.Element} Rendered filter control.
 */
function SearchFilters({
    language,
    filters = EMPTY_SEARCH_FILTERS,
    options = {},
    isLoadingOptions = false,
    optionsError = false,
    onChange,
    onClear,
    onOpenChange,
    open,
    variant = "page"
}) {
    const translate = useTranslation(language);
    const [internalOpen, setInternalOpen] = useState(false);
    const isControlled = typeof open === "boolean";
    const isOpen = isControlled ? open : internalOpen;
    const containerRef = useRef(null);
    const panelId = useId();
    const activeCount = countActiveFilters(filters);
    const genres = Array.isArray(options.genres) ? options.genres : [];
    const platforms = Array.isArray(options.platforms) ? options.platforms : [];

    const setPanelOpen = useCallback((nextOpen) => {
        if (!isControlled) {
            setInternalOpen(nextOpen);
        }
        onOpenChange?.(nextOpen);
    }, [isControlled, onOpenChange]);

    function handleFilterChange(key, value) {
        onChange({ ...filters, [key]: value });
    }

    useEffect(() => {
        if (!isOpen) {
            return undefined;
        }

        function handlePointerDown(event) {
            if (containerRef.current && !containerRef.current.contains(event.target)) {
                setPanelOpen(false);
            }
        }

        document.addEventListener("mousedown", handlePointerDown);
        return () => document.removeEventListener("mousedown", handlePointerDown);
    }, [isOpen, setPanelOpen]);

    useEffect(() => {
        if (!isOpen) {
            return undefined;
        }

        function handleKeyDown(event) {
            // The omnibox owns Escape while the focus is outside the filter control.
            if (event.key === "Escape" && containerRef.current?.contains(event.target)) {
                setPanelOpen(false);
            }
        }

        document.addEventListener("keydown", handleKeyDown);
        return () => document.removeEventListener("keydown", handleKeyDown);
    }, [isOpen, setPanelOpen]);

    return (
        <div
            className={`search-filters search-filters--${variant}`}
            ref={containerRef}
        >
            <button
                type="button"
                className="search-filters-toggle"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setPanelOpen(!isOpen)}
            >
                <span>{translate("search.filters.button")}</span>
                {activeCount > 0 && (
                    <span
                        className="search-filters-count"
                        aria-label={translate("search.filters.activeCount", {
                            count: activeCount
                        })}
                    >
                        {activeCount}
                    </span>
                )}
            </button>

            {isOpen && (
                <FiltersPanel
                    panelId={panelId}
                    translate={translate}
                    filters={filters}
                    genres={genres}
                    platforms={platforms}
                    isLoadingOptions={isLoadingOptions}
                    optionsError={optionsError}
                    onFilterChange={handleFilterChange}
                    onClear={onClear}
                    onClose={() => setPanelOpen(false)}
                />
            )}
        </div>
    );
}

export default SearchFilters;
