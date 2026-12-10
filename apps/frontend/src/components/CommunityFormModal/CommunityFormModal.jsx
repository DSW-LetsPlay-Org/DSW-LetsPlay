import { useEffect, useId, useMemo, useState } from "react";
import { useTranslation } from "../../hooks/useTranslation.js";
import { fetchVideogames } from "../../services/videogameService.js";
import { createCommunity, updateCommunity } from "../../services/communityService.js";
import "./CommunityFormModal.css";

const MIN_GAMES = 1;
const MAX_GAMES = 5;
const MAX_NAME_LENGTH = 150;
const MAX_TEXT_LENGTH = 2000;

function CommunityFormContent({ language, initialCommunity = null, onClose, onSaved }) {
    const translate = useTranslation(language);
    const titleId = useId();
    const isEditing = Boolean(initialCommunity);

    const [name, setName] = useState(initialCommunity?.name ?? "");
    const [description, setDescription] = useState(initialCommunity?.description ?? "");
    const [type, setType] = useState(initialCommunity?.type ?? "PUBLIC");
    const [rules, setRules] = useState(initialCommunity?.rules ?? "");
    const [selectedGameIds, setSelectedGameIds] = useState(() => (
        Array.isArray(initialCommunity?.videogames)
            ? initialCommunity.videogames.map((game) => game.id_videogame)
            : []
    ));
    const [catalogGames, setCatalogGames] = useState([]);
    const [gameSearch, setGameSearch] = useState("");
    const [isLoadingGames, setIsLoadingGames] = useState(true);
    const [isSaving, setIsSaving] = useState(false);
    const [errorMessage, setErrorMessage] = useState(null);

    useEffect(() => {
        let isActive = true;
        const controller = new AbortController();

        fetchVideogames({}, { signal: controller.signal })
            .then((games) => {
                if (!isActive) {
                    return;
                }
                setCatalogGames(Array.isArray(games) ? games : []);
                setIsLoadingGames(false);
            })
            .catch((error) => {
                if (!isActive || error.name === "AbortError") {
                    return;
                }
                setIsLoadingGames(false);
            });

        return () => {
            isActive = false;
            controller.abort();
        };
    }, []);

    const filteredGames = useMemo(() => {
        const query = gameSearch.trim().toLowerCase();
        if (query === "") {
            return catalogGames;
        }
        return catalogGames.filter((game) => game.name.toLowerCase().includes(query));
    }, [catalogGames, gameSearch]);

    const toggleGame = (gameId) => {
        setErrorMessage(null);
        setSelectedGameIds((prev) => {
            if (prev.includes(gameId)) {
                return prev.filter((id) => id !== gameId);
            }
            if (prev.length >= MAX_GAMES) {
                return prev;
            }
            return [...prev, gameId];
        });
    };

    const handleSubmit = async (event) => {
        event.preventDefault();
        if (isSaving) {
            return;
        }

        const trimmedName = name.trim();
        const trimmedDescription = description.trim();
        if (trimmedName === "") {
            setErrorMessage(translate("communities.form.errors.nameRequired"));
            return;
        }
        if (trimmedDescription === "") {
            setErrorMessage(translate("communities.form.errors.descriptionRequired"));
            return;
        }
        if (selectedGameIds.length < MIN_GAMES || selectedGameIds.length > MAX_GAMES) {
            setErrorMessage(translate("communities.form.errors.gamesRange"));
            return;
        }

        setIsSaving(true);
        setErrorMessage(null);

        const payload = {
            name: trimmedName,
            description: trimmedDescription,
            type,
            rules: rules.trim(),
            videogameIds: selectedGameIds,
        };

        try {
            const data = isEditing
                ? await updateCommunity(initialCommunity.id_community, payload)
                : await createCommunity(payload);
            onSaved(data.community);
        } catch (error) {
            if ((typeof navigator !== "undefined" && !navigator.onLine) || error?.name === "TypeError") {
                setErrorMessage(translate("common.networkError"));
                setIsSaving(false);
                return;
            }
            const errorKeyMap = {
                inappropriateContent: "moderation.inappropriateContentError",
                communityNameRequired: "communities.form.errors.nameRequired",
                communityDescriptionRequired: "communities.form.errors.descriptionRequired",
                communityGamesRange: "communities.form.errors.gamesRange",
                communityInvalidGames: "communities.form.errors.gamesRange",
            };
            const mappedKey = errorKeyMap[error?.errorKey] || "communities.form.errors.submit";
            setErrorMessage(translate(mappedKey));
            setIsSaving(false);
        }
    };

    return (
        <div
            className="community-modal-overlay"
            onClick={(event) => {
                if (event.target === event.currentTarget && !isSaving) {
                    onClose();
                }
            }}
            role="presentation"
        >
            <div
                className="community-modal-card"
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
            >
                <header className="community-modal-header">
                    <h2 id={titleId} className="community-modal-title">
                        {isEditing
                            ? translate("communities.form.editTitle")
                            : translate("communities.form.createTitle")}
                    </h2>
                    <button
                        type="button"
                        className="community-modal-close"
                        onClick={onClose}
                        disabled={isSaving}
                        aria-label={translate("communities.form.close")}
                    >
                        ✕
                    </button>
                </header>

                <form className="community-modal-form" onSubmit={handleSubmit}>
                    <div className="community-modal-field">
                        <label htmlFor="community-name-input" className="community-modal-label">
                            {translate("communities.form.nameLabel")}
                        </label>
                        <input
                            id="community-name-input"
                            type="text"
                            className="community-modal-input"
                            maxLength={MAX_NAME_LENGTH}
                            value={name}
                            onChange={(event) => setName(event.target.value)}
                            placeholder={translate("communities.form.namePlaceholder")}
                            disabled={isSaving}
                        />
                    </div>

                    <div className="community-modal-field">
                        <label htmlFor="community-type-select" className="community-modal-label">
                            {translate("communities.form.typeLabel")}
                        </label>
                        <select
                            id="community-type-select"
                            className="community-modal-input"
                            value={type}
                            onChange={(event) => setType(event.target.value)}
                            disabled={isSaving}
                        >
                            <option value="PUBLIC">{translate("communities.public")}</option>
                            <option value="PRIVATE">{translate("communities.private")}</option>
                        </select>
                    </div>

                    <div className="community-modal-field">
                        <label htmlFor="community-desc-input" className="community-modal-label">
                            {translate("communities.form.descriptionLabel")}
                        </label>
                        <textarea
                            id="community-desc-input"
                            className="community-modal-textarea"
                            rows={3}
                            maxLength={MAX_TEXT_LENGTH}
                            value={description}
                            onChange={(event) => setDescription(event.target.value)}
                            placeholder={translate("communities.form.descriptionPlaceholder")}
                            disabled={isSaving}
                        />
                    </div>

                    <div className="community-modal-field">
                        <label htmlFor="community-rules-input" className="community-modal-label">
                            {translate("communities.form.rulesLabel")}
                        </label>
                        <textarea
                            id="community-rules-input"
                            className="community-modal-textarea"
                            rows={3}
                            maxLength={MAX_TEXT_LENGTH}
                            value={rules}
                            onChange={(event) => setRules(event.target.value)}
                            placeholder={translate("communities.form.rulesPlaceholder")}
                            disabled={isSaving}
                        />
                    </div>

                    <div className="community-modal-field">
                        <div className="community-modal-games-head">
                            <span className="community-modal-label">
                                {translate("communities.form.gamesLabel")}
                            </span>
                            <span className="community-modal-games-count">
                                {selectedGameIds.length}/{MAX_GAMES}
                            </span>
                        </div>
                        <input
                            type="search"
                            className="community-modal-input"
                            value={gameSearch}
                            onChange={(event) => setGameSearch(event.target.value)}
                            placeholder={translate("communities.form.gamesSearchPlaceholder")}
                            disabled={isSaving}
                        />
                        {isLoadingGames ? (
                            <p className="community-modal-hint">{translate("communities.form.loadingGames")}</p>
                        ) : (
                            <div className="community-modal-games-list" role="group">
                                {filteredGames.map((game) => {
                                    const isSelected = selectedGameIds.includes(game.id_videogame);
                                    const isDisabled = !isSelected && selectedGameIds.length >= MAX_GAMES;
                                    return (
                                        <button
                                            key={game.id_videogame}
                                            type="button"
                                            className={`community-game-chip${isSelected ? " is-selected" : ""}`}
                                            onClick={() => toggleGame(game.id_videogame)}
                                            disabled={isSaving || isDisabled}
                                        >
                                            {game.name}
                                        </button>
                                    );
                                })}
                            </div>
                        )}
                    </div>

                    {errorMessage && (
                        <p className="community-modal-error" role="alert">{errorMessage}</p>
                    )}

                    <footer className="community-modal-footer">
                        <button
                            type="button"
                            className="communities-btn communities-btn--secondary"
                            onClick={onClose}
                            disabled={isSaving}
                        >
                            {translate("communities.form.cancel")}
                        </button>
                        <button
                            type="submit"
                            className="communities-btn communities-btn--primary"
                            disabled={isSaving}
                        >
                            {isSaving
                                ? translate("communities.form.saving")
                                : translate("communities.form.save")}
                        </button>
                    </footer>
                </form>
            </div>
        </div>
    );
}

/**
 * Modal for creating or editing a community and its rules (CU-08, CU-09, RF-84, RF-85).
 *
 * @param {Object} props - Modal props.
 * @returns {JSX.Element|null} The rendered modal when open.
 */
function CommunityFormModal({ isOpen, language, initialCommunity = null, onClose, onSaved }) {
    if (!isOpen) {
        return null;
    }

    return (
        <CommunityFormContent
            key={initialCommunity?.id_community ?? "new"}
            language={language}
            initialCommunity={initialCommunity}
            onClose={onClose}
            onSaved={onSaved}
        />
    );
}

export default CommunityFormModal;
