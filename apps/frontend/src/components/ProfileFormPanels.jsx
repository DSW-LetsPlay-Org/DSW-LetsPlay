import { useRef, useState } from "react";
import SelectableChip from "./SelectableChip.jsx";
import { getProfileInitials } from "../services/followService.js";

/**
 * Input field of the profile form: label, control, optional hint, and validation message.
 *
 * @param {Object} props - The component props.
 * @param {string} props.id - The id linking the label with the control.
 * @param {string} props.label - The translated field label.
 * @param {string} props.value - The current field value.
 * @param {string} props.placeholder - The translated placeholder text.
 * @param {string|null} props.error - The validation message, or null when valid.
 * @param {boolean} [props.isMultiline] - Renders a textarea instead of an input.
 * @param {number} [props.maxLength] - Optional maximum character length.
 * @param {string} [props.counterText] - Optional character counter shown next to the label.
 * @param {(value: string) => void} props.onChange - Callback fired on every change.
 * @returns {JSX.Element} The rendered field.
 */
export function ProfileField({
    id,
    label,
    value,
    placeholder,
    error,
    isMultiline = false,
    maxLength,
    counterText,
    onChange,
}) {
    const errorClass = error === null ? "" : " profile-field--invalid";
    const handleChange = (event) => onChange(event.target.value);

    return (
        <div className={`profile-field${errorClass}`}>
            <div className="profile-label-row">
                <label className="profile-label" htmlFor={id}>{label}</label>
                {counterText && (
                    <span className="profile-counter">{counterText}</span>
                )}
            </div>
            {isMultiline ? (
                <textarea
                    id={id}
                    className="profile-textarea"
                    value={value}
                    placeholder={placeholder}
                    maxLength={maxLength}
                    aria-invalid={error !== null}
                    onChange={handleChange}
                />
            ) : (
                <input
                    id={id}
                    className="profile-input"
                    type="text"
                    value={value}
                    placeholder={placeholder}
                    maxLength={maxLength}
                    aria-invalid={error !== null}
                    onChange={handleChange}
                />
            )}
            {error !== null && <p className="profile-error" role="alert">{error}</p>}
        </div>
    );
}

/**
 * Grid of selectable videogames from the official catalog for the personal library.
 *
 * @param {Object} props - The component props.
 * @param {Object[]} props.videogames - The active videogame catalog.
 * @param {string[]} props.selectedVideogames - The currently selected videogame UUIDs.
 * @param {(videogameId: string) => void} props.onToggle - Toggle callback.
 * @returns {JSX.Element} The rendered videogame grid.
 */
export function VideogameGrid({ videogames, selectedVideogames, onToggle }) {
    return (
        <div className="profile-chip-grid">
            {videogames.map((videogame) => (
                <SelectableChip
                    key={videogame.id_videogame}
                    optionId={videogame.id_videogame}
                    optionLabel={videogame.name}
                    isSelected={selectedVideogames.includes(videogame.id_videogame)}
                    onToggle={onToggle}
                />
            ))}
        </div>
    );
}

/**
 * Avatar uploader and live circular preview with optional URL input.
 *
 * @param {Object} props - Component props.
 * @param {string} props.avatarUrl - Current avatar URL.
 * @param {string} props.displayName - Display name or username used for fallback initials.
 * @param {boolean} props.isUploading - Whether an upload is currently in flight.
 * @param {string|null} props.uploadError - Upload error message, if any.
 * @param {(key: string) => string} props.translate - Translation helper.
 * @param {(file: File) => void} props.onSelectFile - Called when the user selects an image file.
 * @param {(value: string) => void} props.onUrlChange - Called when the URL input changes.
 * @param {() => void} props.onRemove - Clears the current avatar URL.
 * @returns {JSX.Element} The rendered avatar field.
 */
export function ProfileAvatarField({
    avatarUrl,
    displayName,
    isUploading,
    uploadError,
    translate,
    onSelectFile,
    onUrlChange,
    onRemove,
}) {
    const fileInputRef = useRef(null);
    const [failedUrl, setFailedUrl] = useState("");
    const initials = getProfileInitials(displayName || "LP");
    const showImage = Boolean(avatarUrl) && failedUrl !== avatarUrl;

    const handleFileChange = (event) => {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (file) {
            setFailedUrl("");
            onSelectFile(file);
        }
    };

    return (
        <div className="profile-field">
            <label className="profile-label" htmlFor="profile-avatar-url">
                {translate("profile.fields.avatarUrl")}
            </label>
            <div className="profile-avatar-editor">
                <div className="profile-avatar-preview">
                    {showImage ? (
                        <img
                            src={avatarUrl}
                            alt={displayName || translate("profile.fields.avatarUrl")}
                            className="profile-avatar-img"
                            onError={() => setFailedUrl(avatarUrl)}
                        />
                    ) : (
                        <span className="profile-avatar-initials">{initials}</span>
                    )}
                </div>
                <div className="profile-avatar-controls">
                    <div className="profile-avatar-buttons">
                        <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/png,image/jpeg,image/webp,image/gif"
                            className="profile-avatar-file-input"
                            onChange={handleFileChange}
                        />
                        <button
                            type="button"
                            className="profile-button profile-button--secondary"
                            disabled={isUploading}
                            onClick={() => fileInputRef.current?.click()}
                        >
                            {isUploading
                                ? translate("profile.avatar.uploading")
                                : translate("profile.avatar.upload")}
                        </button>
                        {avatarUrl && (
                            <button
                                type="button"
                                className="profile-button profile-button--secondary"
                                disabled={isUploading}
                                onClick={onRemove}
                            >
                                {translate("profile.avatar.remove")}
                            </button>
                        )}
                    </div>
                    <p className="profile-avatar-hint">{translate("profile.avatar.hint")}</p>
                    <input
                        id="profile-avatar-url"
                        className="profile-input"
                        type="text"
                        value={avatarUrl}
                        placeholder={translate("profile.placeholders.avatarUrl")}
                        aria-label={translate("profile.avatar.orUrl")}
                        onChange={(event) => {
                            setFailedUrl("");
                            onUrlChange(event.target.value);
                        }}
                    />
                </div>
            </div>
            {uploadError !== null && <p className="profile-error" role="alert">{uploadError}</p>}
        </div>
    );
}

/**
 * Read-only summary of the saved profile shown on the confirmed/view screen.
 *
 * @param {Object} props - The component props.
 * @param {Object} props.profile - The saved profile.
 * @param {Object[]} props.videogames - Active catalog used to resolve game names.
 * @param {(key: string) => string} props.translate - The translation function.
 * @returns {JSX.Element} The rendered summary list.
 */
export function ProfileSummary({ profile, videogames, translate }) {
    const catalogById = new Map(
        (videogames || []).map((game) => [game.id_videogame, game.name])
    );
    const savedById = new Map(
        (profile.videogames || []).map((game) => [game.id_videogame, game.name])
    );
    const selectedNames = (profile.selectedVideogames || [])
        .map((id) => savedById.get(id) || catalogById.get(id) || id);

    return (
        <dl className="profile-summary-list">
            <div className="profile-summary-row">
                <dt className="profile-summary-label">{translate("profile.fields.visibleName")}</dt>
                <dd className="profile-summary-value">{profile.visibleName}</dd>
            </div>
            <div className="profile-summary-row">
                <dt className="profile-summary-label">{translate("profile.fields.bio")}</dt>
                <dd className="profile-summary-value">
                    {profile.bio || translate("profile.summary.empty")}
                </dd>
            </div>
            <div className="profile-summary-row">
                <dt className="profile-summary-label">{translate("profile.summary.videogames")}</dt>
                <dd className="profile-summary-chips">
                    {selectedNames.map((name) => (
                        <span key={name} className="profile-summary-chip">{name}</span>
                    ))}
                </dd>
            </div>
        </dl>
    );
}

/**
 * Profile overview card shown when the user has a completed profile and is not editing.
 *
 * @param {Object} props - The component props.
 * @param {Object} props.profile - The saved profile.
 * @param {Object[]} props.videogames - Active videogame catalog.
 * @param {(key: string) => string} props.translate - The translation function.
 * @param {() => void} props.onEdit - Edit action.
 * @returns {JSX.Element} The rendered profile overview panel.
 */
export function ConfirmedProfilePanel({ profile, videogames, translate, onEdit }) {
    const displayName = profile.visibleName || profile.username || "";
    const initials = getProfileInitials(displayName);

    return (
        <section className="profile-card profile-card--confirmed" aria-labelledby="profile-confirmed-title">
            <div className="profile-overview-banner" aria-hidden="true" />
            <div className="profile-overview-header">
                <div className="profile-avatar-circle">
                    {profile.avatarUrl ? (
                        <img
                            src={profile.avatarUrl}
                            alt={displayName}
                            className="profile-avatar-img"
                        />
                    ) : (
                        <span className="profile-avatar-initials">{initials}</span>
                    )}
                </div>
                <button
                    type="button"
                    className="profile-button profile-button--primary"
                    onClick={onEdit}
                >
                    {translate("profile.confirmed.edit")}
                </button>
            </div>
            <div className="profile-overview-body">
                <h2 id="profile-confirmed-title" className="profile-section-title">
                    {displayName}
                </h2>
                {profile.username && (
                    <p className="profile-username">@{profile.username}</p>
                )}
                <ProfileSummary profile={profile} videogames={videogames} translate={translate} />
            </div>
        </section>
    );
}
