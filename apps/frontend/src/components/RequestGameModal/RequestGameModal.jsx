import { useId, useState } from "react";
import { useTranslation } from "../../hooks/useTranslation.js";
import { submitVideogameRequest } from "../../services/videogameService.js";
import "../CommunityFormModal/CommunityFormModal.css";

/**
 * Modal dialog allowing players to request a new videogame to be added to the catalog (CU-14).
 *
 * @param {Object} props - Component props.
 * @param {boolean} props.isOpen - Whether the modal is visible.
 * @param {string} props.language - Active language code.
 * @param {() => void} props.onClose - Called when dismissed.
 * @param {() => void} [props.onSubmitted] - Called after successful submission.
 * @returns {JSX.Element|null}
 */
function RequestGameModal({ isOpen, language, onClose, onSubmitted }) {
    const translate = useTranslation(language);
    const titleId = useId();
    const [name, setName] = useState("");
    const [description, setDescription] = useState("");
    const [genre, setGenre] = useState("");
    const [platform, setPlatform] = useState("");
    const [coverUrl, setCoverUrl] = useState("");
    const [additionalInfo, setAdditionalInfo] = useState("");
    const [isSaving, setIsSaving] = useState(false);
    const [errorMessage, setErrorMessage] = useState("");

    if (!isOpen) {
        return null;
    }

    async function handleSubmit(event) {
        event.preventDefault();
        if (isSaving) {
            return;
        }
        const trimmedName = name.trim();
        const trimmedDescription = description.trim();
        if (trimmedName.length < 2) {
            setErrorMessage(translate("exploreGames.requestModal.errors.nameRequired"));
            return;
        }
        if (trimmedDescription.length < 10) {
            setErrorMessage(translate("exploreGames.requestModal.errors.descriptionRequired"));
            return;
        }

        setIsSaving(true);
        setErrorMessage("");
        try {
            await submitVideogameRequest({
                name: trimmedName,
                description: trimmedDescription,
                genre: genre.trim() || undefined,
                platform: platform.trim() || undefined,
                coverUrl: coverUrl.trim() || undefined,
                additionalInfo: additionalInfo.trim() || undefined,
            });
            setName("");
            setDescription("");
            setGenre("");
            setPlatform("");
            setCoverUrl("");
            setAdditionalInfo("");
            onSubmitted?.();
        } catch (error) {
            if (error.status === 409) {
                setErrorMessage(translate("exploreGames.requestModal.errors.duplicate"));
            } else {
                setErrorMessage(translate("exploreGames.requestModal.errors.submit"));
            }
        } finally {
            setIsSaving(false);
        }
    }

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
            <div className="community-modal-card" role="dialog" aria-modal="true" aria-labelledby={titleId}>
                <header className="community-modal-header">
                    <h2 id={titleId} className="community-modal-title">
                        {translate("exploreGames.requestModal.title")}
                    </h2>
                    <button
                        type="button"
                        className="community-modal-close"
                        onClick={onClose}
                        disabled={isSaving}
                        aria-label={translate("exploreGames.requestModal.close")}
                    >
                        ✕
                    </button>
                </header>

                <form className="community-modal-form" onSubmit={handleSubmit}>
                    <label className="community-modal-field">
                        <span>{translate("exploreGames.requestModal.nameLabel")}</span>
                        <input
                            type="text"
                            maxLength={150}
                            value={name}
                            onChange={(event) => setName(event.target.value)}
                            placeholder={translate("exploreGames.requestModal.namePlaceholder")}
                            disabled={isSaving}
                        />
                    </label>

                    <label className="community-modal-field">
                        <span>{translate("exploreGames.requestModal.descriptionLabel")}</span>
                        <textarea
                            rows={3}
                            maxLength={1000}
                            value={description}
                            onChange={(event) => setDescription(event.target.value)}
                            placeholder={translate("exploreGames.requestModal.descriptionPlaceholder")}
                            disabled={isSaving}
                        />
                    </label>

                    <label className="community-modal-field">
                        <span>{translate("exploreGames.requestModal.genreLabel")}</span>
                        <input
                            type="text"
                            maxLength={100}
                            value={genre}
                            onChange={(event) => setGenre(event.target.value)}
                            placeholder={translate("exploreGames.requestModal.genrePlaceholder")}
                            disabled={isSaving}
                        />
                    </label>

                    <label className="community-modal-field">
                        <span>{translate("exploreGames.requestModal.platformLabel")}</span>
                        <input
                            type="text"
                            maxLength={100}
                            value={platform}
                            onChange={(event) => setPlatform(event.target.value)}
                            placeholder={translate("exploreGames.requestModal.platformPlaceholder")}
                            disabled={isSaving}
                        />
                    </label>

                    <label className="community-modal-field">
                        <span>{translate("exploreGames.requestModal.coverUrlLabel")}</span>
                        <input
                            type="url"
                            maxLength={500}
                            value={coverUrl}
                            onChange={(event) => setCoverUrl(event.target.value)}
                            placeholder="https://..."
                            disabled={isSaving}
                        />
                    </label>

                    <label className="community-modal-field">
                        <span>{translate("exploreGames.requestModal.additionalInfoLabel")}</span>
                        <input
                            type="text"
                            maxLength={300}
                            value={additionalInfo}
                            onChange={(event) => setAdditionalInfo(event.target.value)}
                            placeholder={translate("exploreGames.requestModal.additionalInfoPlaceholder")}
                            disabled={isSaving}
                        />
                    </label>

                    {errorMessage && (
                        <p className="community-modal-error" role="alert">
                            {errorMessage}
                        </p>
                    )}

                    <footer className="community-modal-actions">
                        <button
                            type="button"
                            className="community-modal-btn community-modal-btn--secondary"
                            onClick={onClose}
                            disabled={isSaving}
                        >
                            {translate("exploreGames.requestModal.cancel")}
                        </button>
                        <button
                            type="submit"
                            className="community-modal-btn community-modal-btn--primary"
                            disabled={isSaving}
                        >
                            {isSaving
                                ? translate("exploreGames.requestModal.submitting")
                                : translate("exploreGames.requestModal.submit")}
                        </button>
                    </footer>
                </form>
            </div>
        </div>
    );
}

export default RequestGameModal;
