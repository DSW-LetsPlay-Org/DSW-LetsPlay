import { useState } from "react";
import { resolveMediaUrl } from "../../services/apiConfig.js";
import "./UserAvatar.css";

/**
 * Computes up to two uppercase initials from a display name or username.
 *
 * @param {string} name - Display name or username.
 * @returns {string} One or two uppercase initials, or "?" when there is no usable name.
 */
function getProfileInitials(name) {
    if (typeof name !== "string" || name.trim() === "") {
        return "?";
    }
    const words = name.trim().split(/\s+/);
    if (words.length === 1) {
        return words[0].slice(0, 2).toUpperCase();
    }
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

/**
 * Renders a user avatar with the profile photo and an initials fallback.
 * It is decorative, so the accessible name comes from the adjacent text.
 *
 * @param {Object} props - Component props.
 * @param {string} props.name - Display name or username used for the fallback initials.
 * @param {string|null|undefined} props.photoUrl - Public URL of the profile photo.
 * @param {string} [props.className] - Extra class names that define size and placement.
 * @returns {JSX.Element} The rendered avatar.
 */
function UserAvatar({ name, photoUrl, className = "" }) {
    const [failedPhotoUrl, setFailedPhotoUrl] = useState(null);
    const resolvedPhotoUrl = resolveMediaUrl(photoUrl);
    const showImage = resolvedPhotoUrl !== "" && failedPhotoUrl !== resolvedPhotoUrl;
    const avatarClassName = className ? `user-avatar ${className}` : "user-avatar";

    return (
        <span className={avatarClassName} aria-hidden="true">
            {showImage ? (
                <img
                    src={resolvedPhotoUrl}
                    alt=""
                    className="user-avatar-img"
                    onError={() => setFailedPhotoUrl(resolvedPhotoUrl)}
                />
            ) : (
                getProfileInitials(name)
            )}
        </span>
    );
}

export default UserAvatar;
