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
