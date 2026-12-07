import { useEffect, useRef, useState } from "react";
import { useTranslation } from "../../hooks/useTranslation.js";
import { useSearchSuggestions } from "../../hooks/useSearchSuggestions.js";
import { MIN_SEARCH_LENGTH } from "../../services/searchService.js";
import UserAvatar from "../UserAvatar/UserAvatar.jsx";
import "./Omnibox.css";

const GROUP_KEYS = ["users", "games", "communities", "posts"];
const MAX_PREVIEW_LENGTH = 80;
const LISTBOX_ID = "app-omnibox-listbox";
const OPTION_ID_PREFIX = "app-omnibox-option-";

/**
 * Truncates long result text so the suggestion row keeps a single line.
 *
 * @param {string|null|undefined} text - Raw text.
 * @param {number} maxLength - Maximum visible characters.
 * @returns {string} The truncated text.
 */
function truncate(text, maxLength = MAX_PREVIEW_LENGTH) {
    if (typeof text !== "string") {
        return "";
    }
    const trimmed = text.trim();
    return trimmed.length > maxLength ? `${trimmed.slice(0, maxLength)}…` : trimmed;
}

/**
 * Builds the flat, keyboard-navigable list of suggestions.
 *
 * @param {Object} suggestions - Suggestions grouped by result type.
 * @returns {Array<{group: string, entry: Object}>} Flat list in display order.
 */
function flattenSuggestions(suggestions) {
    return GROUP_KEYS.flatMap((group) => (
        suggestions[group].map((entry) => ({ group, entry }))
    ));
}

/**
 * Renders the visual content of one suggestion.
 *
 * @param {Object} props - Component props.
 * @param {string} props.group - Result group.
 * @param {Object} props.entry - Result record.
 * @param {Function} props.translate - Translation function.
 * @returns {JSX.Element} Suggestion content.
 */
function SuggestionContent({ group, entry, translate }) {
    if (group === "users") {
        const name = entry.display_name || entry.username;
        return (
            <>
                <UserAvatar
                    name={name}
                    photoUrl={entry.profile_photo_url}
                    className="omnibox-avatar"
                />
                <span className="omnibox-option-text">
                    <span className="omnibox-option-title">{name}</span>
                    <span className="omnibox-option-meta">@{entry.username}</span>
                </span>
                {entry.is_private && (
                    <span className="omnibox-private-badge">
                        {translate("omnibox.privateBadge")}
                    </span>
                )}
            </>
        );
    }

    if (group === "games") {
        const meta = [entry.genre, entry.platform].filter(Boolean).join(" · ");
        return (
            <span className="omnibox-option-text">
                <span className="omnibox-option-title">{entry.name}</span>
                {meta && <span className="omnibox-option-meta">{meta}</span>}
            </span>
        );
    }

    if (group === "communities") {
        return (
            <span className="omnibox-option-text">
                <span className="omnibox-option-title">{entry.name}</span>
                <span className="omnibox-option-meta">
                    {translate("search.community.members", { count: entry.member_count })}
                </span>
            </span>
        );
    }

    return (
        <span className="omnibox-option-text">
            <span className="omnibox-option-title">
                {truncate(entry.content) || translate("search.post.fallback")}
            </span>
            <span className="omnibox-option-meta">
                {entry.author_display_name || entry.author_username}
            </span>
        </span>
    );
}

/**
 * Global search box of the header. Shows grouped suggestions while typing and
 * submits the full results page on Enter.
 *
 * @param {Object} props - Component props.
 * @param {string} props.language - Active UI language code.
 * @param {string} props.value - Controlled input text.
 * @param {Function} props.onChange - Called with the next input text.
 * @param {Function} props.onSearch - Called with the submitted query.
 * @param {Function} props.onSelectUser - Opens a user profile.
 * @param {Function} props.onSelectGame - Opens a videogame detail page.
 * @param {Function} props.onOpenResults - Opens the results page on a given tab.
 * @param {Function} [props.onSessionExpired] - Called when the session is rejected.
 * @returns {JSX.Element} The omnibox.
 */
function Omnibox({
    language,
    value,
    onChange,
    onSearch,
    onSelectUser,
    onSelectGame,
    onOpenResults,
    onSessionExpired
}) {
    const translate = useTranslation(language);
    const containerRef = useRef(null);
    const [isOpen, setIsOpen] = useState(false);
    const [activeIndex, setActiveIndex] = useState(-1);
    const trimmedValue = value.trim();
    const canSearch = trimmedValue.length >= MIN_SEARCH_LENGTH;
    const { suggestions, isLoading } = useSearchSuggestions({
        query: value,
        enabled: isOpen,
        onSessionExpired
    });
    const items = flattenSuggestions(suggestions);
    const isPanelVisible = isOpen && canSearch;

    useEffect(() => {
        function handlePointerDown(event) {
            if (containerRef.current && !containerRef.current.contains(event.target)) {
                setIsOpen(false);
                setActiveIndex(-1);
            }
        }

        document.addEventListener("mousedown", handlePointerDown);
        return () => document.removeEventListener("mousedown", handlePointerDown);
    }, []);

    function closePanel() {
        setIsOpen(false);
        setActiveIndex(-1);
    }

    function handleSelect(item) {
        if (!item) {
            return;
        }
        const { group, entry } = item;
        if (group === "users") {
            onSelectUser(entry.id_user);
        } else if (group === "games") {
            onSelectGame(entry.id_videogame);
        } else if (group === "communities") {
            onOpenResults(trimmedValue, "communities");
        } else {
            onOpenResults(trimmedValue, "posts");
        }
        closePanel();
    }

    function handleChange(event) {
        onChange(event.target.value);
        setIsOpen(true);
        setActiveIndex(-1);
    }

    function handleFocus() {
        if (canSearch) {
            setIsOpen(true);
        }
    }

    function handleKeyDown(event) {
        if (event.key === "Escape") {
            closePanel();
            return;
        }
        if (event.key === "ArrowDown") {
            event.preventDefault();
            if (!isPanelVisible) {
                setIsOpen(true);
                return;
            }
            setActiveIndex((previous) => (
                items.length === 0 ? -1 : (previous + 1) % items.length
            ));
            return;
        }
        if (event.key === "ArrowUp") {
            event.preventDefault();
            if (!isPanelVisible) {
                setIsOpen(true);
                return;
            }
            setActiveIndex((previous) => (
                items.length === 0 ? -1 : (previous - 1 + items.length) % items.length
            ));
            return;
        }
        if (event.key === "Enter" && activeIndex >= 0 && items[activeIndex]) {
            event.preventDefault();
            handleSelect(items[activeIndex]);
        }
    }

    function handleSubmit(event) {
        event.preventDefault();
        if (!canSearch) {
            return;
        }
        closePanel();
        onSearch(trimmedValue);
    }

    function handleViewAll() {
        closePanel();
        onOpenResults(trimmedValue, "all");
    }

    function renderGroup(group) {
        const groupItems = suggestions[group];
        if (groupItems.length === 0) {
            return null;
        }
        const firstIndex = items.findIndex((item) => item.group === group);
        return (
            <li key={group} className="omnibox-group" role="presentation">
                <p className="omnibox-group-title" role="presentation">
                    {translate(`omnibox.groups.${group}`)}
                </p>
                <ul className="omnibox-group-list" role="presentation">
                    {groupItems.map((entry, position) => {
                        const index = firstIndex + position;
                        const isActive = index === activeIndex;
                        return (
                            <li
                                key={`${group}-${index}`}
                                id={`${OPTION_ID_PREFIX}${index}`}
                                role="option"
                                aria-selected={isActive}
                                className={
                                    isActive
                                        ? "omnibox-option omnibox-option--active"
                                        : "omnibox-option"
                                }
                                onMouseEnter={() => setActiveIndex(index)}
                                onClick={() => handleSelect({ group, entry })}
                            >
                                <SuggestionContent
                                    group={group}
                                    entry={entry}
                                    translate={translate}
                                />
                            </li>
                        );
                    })}
                </ul>
            </li>
        );
    }

    return (
        <div className="omnibox" ref={containerRef}>
            <form className="omnibox-form" role="search" onSubmit={handleSubmit}>
                <label htmlFor="app-global-search" className="app-sr-only">
                    {translate("omnibox.label")}
                </label>
                <input
                    id="app-global-search"
                    type="search"
                    className="app-search-input omnibox-input"
                    value={value}
                    onChange={handleChange}
                    onFocus={handleFocus}
                    onKeyDown={handleKeyDown}
                    placeholder={translate("omnibox.placeholder")}
                    autoComplete="off"
                    role="combobox"
                    aria-expanded={isPanelVisible}
                    aria-controls={LISTBOX_ID}
                    aria-autocomplete="list"
                    aria-activedescendant={
                        activeIndex >= 0 ? `${OPTION_ID_PREFIX}${activeIndex}` : undefined
                    }
                />
            </form>

            {isPanelVisible && (
                <div className="omnibox-panel">
                    {isLoading && (
                        <p className="omnibox-status" role="status">
                            {translate("omnibox.loading")}
                        </p>
                    )}

                    {!isLoading && items.length === 0 && (
                        <p className="omnibox-status" role="status">
                            {translate("omnibox.noResults", { query: trimmedValue })}
                        </p>
                    )}

                    {!isLoading && items.length > 0 && (
                        <ul id={LISTBOX_ID} className="omnibox-list" role="listbox">
                            {GROUP_KEYS.map(renderGroup)}
                        </ul>
                    )}

                    <button
                        type="button"
                        className="omnibox-view-all"
                        onClick={handleViewAll}
                    >
                        {translate("omnibox.viewAll")}
                    </button>
                </div>
            )}
        </div>
    );
}

export default Omnibox;
