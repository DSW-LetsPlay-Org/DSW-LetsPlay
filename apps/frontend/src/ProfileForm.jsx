import { useEffect, useState } from "react";
import {
    MIN_VIDEOGAME_SELECTIONS,
    MAX_VIDEOGAME_SELECTIONS,
    MAX_VISIBLE_NAME_LENGTH,
    MAX_BIO_LENGTH,
    createEmptyProfile,
} from "./data/profileFormData.js";
import { loadProfile, saveProfile, mergeStoredProfile, uploadProfileAvatar } from "./services/profileService.js";
import { fetchVideogames } from "./services/videogameService.js";
import { useTranslation } from "./hooks/useTranslation.js";
import {
    ProfileField,
    ProfileAvatarField,
    VideogameGrid,
    ConfirmedProfilePanel,
} from "./components/ProfileFormPanels.jsx";
import GamerPreferencesSection from "./components/GamerPreferencesSection.jsx";
import FollowListModal from "./components/FollowListModal.jsx";
import AccountPrivacySection from "./components/AccountPrivacySection.jsx";
import ProfilePosts from "./components/ProfilePosts/ProfilePosts.jsx";
import { fetchUserProfile } from "./services/followService.js";
import "./ProfileForm.css";

const UNAUTHORIZED_STATUS = 401;

/**
 * Validates the profile draft and returns the first error message found, or null.
 *
 * @param {Object} profile - The profile draft to validate.
 * @param {(key: string, values?: Object|null) => string} translate - The translation function.
 * @returns {string|null} A translated error message, or null when valid.
 */
function getProfileError(profile, translate) {
    if (profile.visibleName.trim() === "") {
        return translate("profile.errors.visibleNameRequired");
    }
    if (profile.visibleName.trim().length > MAX_VISIBLE_NAME_LENGTH) {
        return translate("profile.errors.visibleNameTooLong", { count: MAX_VISIBLE_NAME_LENGTH });
    }
    if (profile.bio.trim().length > MAX_BIO_LENGTH) {
        return translate("profile.errors.bioTooLong", { count: MAX_BIO_LENGTH });
    }
    if (profile.selectedVideogames.length < MIN_VIDEOGAME_SELECTIONS) {
        return translate("profile.errors.videogamesMin", { count: MIN_VIDEOGAME_SELECTIONS });
    }
    if (profile.selectedVideogames.length > MAX_VIDEOGAME_SELECTIONS) {
        return translate("profile.errors.videogamesMax", { count: MAX_VIDEOGAME_SELECTIONS });
    }
    return null;
}

/**
 * Profile form with general information, avatar, biography, and personal library of 1 to 5 videogames.
 *
 * @param {Object} props - The component props.
 * @param {string} props.language - The current application language code.
 * @param {string} props.currentUserId - The signed-in account uuid.
 * @param {number} [props.postsReloadTick] - Counter that triggers a posts refresh after publishing.
 * @param {(userId: string) => void} props.onOpenUserProfile - Opens another account's profile.
 * @param {(profile: Object) => void} [props.onProfileUpdated] - Called after the profile is saved.
 * @param {() => void} [props.onSessionExpired] - Called when the server reports that the session has expired.
 * @returns {JSX.Element} The rendered profile form.
 */
function ProfileForm({
    language,
    currentUserId,
    postsReloadTick = 0,
    onOpenUserProfile,
    onProfileUpdated,
    onSessionExpired
}) {
    const translate = useTranslation(language);
    const [profile, setProfile] = useState(createEmptyProfile);
    const [savedProfile, setSavedProfile] = useState(null);
    const [catalogVideogames, setCatalogVideogames] = useState([]);
    const [isLoading, setIsLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);
    const [reloadTick, setReloadTick] = useState(0);
    const [formError, setFormError] = useState(null);
    const [saveError, setSaveError] = useState(null);
    const [isSaving, setIsSaving] = useState(false);
    const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
    const [avatarUploadError, setAvatarUploadError] = useState(null);
    const [isEditing, setIsEditing] = useState(false);
    const [connections, setConnections] = useState({ followers: 0, following: 0 });
    const [openConnectionList, setOpenConnectionList] = useState(null);

    useEffect(() => {
        let isActive = true;
        const controller = new AbortController();

        Promise.all([
            loadProfile({ signal: controller.signal }),
            fetchVideogames({}, { signal: controller.signal }),
            fetchUserProfile(currentUserId, { signal: controller.signal }),
        ])
            .then(([loadedProfile, videogames, userSocial]) => {
                if (!isActive) {
                    return;
                }
                setCatalogVideogames(videogames);
                setSavedProfile(loadedProfile);
                setProfile(mergeStoredProfile(loadedProfile));
                setIsEditing(!loadedProfile.isCompleted);
                setConnections(userSocial?.counts || { followers: 0, following: 0 });
                setLoadError(false);
                setIsLoading(false);
            })
            .catch((error) => {
                if (!isActive || error.name === "AbortError") {
                    return;
                }
                if (error.status === UNAUTHORIZED_STATUS) {
                    onSessionExpired?.();
                    return;
                }
                setLoadError(true);
                setIsLoading(false);
            });

        return () => {
            isActive = false;
            controller.abort();
        };
    }, [currentUserId, onSessionExpired, reloadTick]);

    const handleRetryLoad = () => {
        setIsLoading(true);
        setLoadError(false);
        setReloadTick((prev) => prev + 1);
    };

    const handleFieldChange = (fieldName, value) => {
        setProfile((prev) => ({ ...prev, [fieldName]: value }));
        setFormError(null);
        setSaveError(null);
    };

    const handleToggleVideogame = (videogameId) => {
        const isSelected = profile.selectedVideogames.includes(videogameId);
        const reachMaxSelections = !isSelected
            && profile.selectedVideogames.length >= MAX_VIDEOGAME_SELECTIONS;
        if (reachMaxSelections) {
            setFormError(translate("profile.errors.videogamesMax", { count: MAX_VIDEOGAME_SELECTIONS }));
            return;
        }
        const nextSelection = isSelected
            ? profile.selectedVideogames.filter((currentId) => currentId !== videogameId)
            : [...profile.selectedVideogames, videogameId];
        setProfile((prev) => ({ ...prev, selectedVideogames: nextSelection }));
        setFormError(null);
    };

    const handleSave = async () => {
        const validationError = getProfileError(profile, translate);
        if (validationError !== null) {
            setFormError(validationError);
            return;
        }
        setIsSaving(true);
        setSaveError(null);
        try {
            const updatedProfile = await saveProfile(profile);
            setSavedProfile(updatedProfile);
            setProfile(mergeStoredProfile(updatedProfile));
            setIsEditing(false);
            onProfileUpdated?.(updatedProfile);
        } catch (error) {
            if (error.status === UNAUTHORIZED_STATUS) {
                onSessionExpired?.();
                return;
            }
            const message = error?.errorKey === "inappropriateContent"
                ? translate("moderation.inappropriateContentError")
                : translate("profile.errors.save");
            setSaveError(message);
        } finally {
            setIsSaving(false);
        }
    };

    const handleEdit = () => {
        setProfile(mergeStoredProfile(savedProfile));
        setIsEditing(true);
        setFormError(null);
        setSaveError(null);
    };

    const handleCancelEdit = () => {
        setProfile(mergeStoredProfile(savedProfile));
        setIsEditing(false);
        setFormError(null);
        setSaveError(null);
        setAvatarUploadError(null);
    };

    const handleAvatarFileSelect = async (file) => {
        setIsUploadingAvatar(true);
        setAvatarUploadError(null);
        try {
            const uploadedUrl = await uploadProfileAvatar(file);
            setProfile((prev) => ({ ...prev, avatarUrl: uploadedUrl }));
        } catch (error) {
            if (error.status === UNAUTHORIZED_STATUS) {
                onSessionExpired?.();
                return;
            }
            if (error.code === "INVALID_IMAGE_TYPE") {
                setAvatarUploadError(translate("profile.errors.avatarType"));
            } else if (error.code === "IMAGE_TOO_LARGE") {
                setAvatarUploadError(translate("profile.errors.avatarSize"));
            } else {
                setAvatarUploadError(translate("profile.errors.avatarUpload"));
            }
        } finally {
            setIsUploadingAvatar(false);
        }
    };

    if (isLoading) {
        return (
            <ProfileLayout translate={translate}>
                <section className="profile-card">
                    <p className="profile-section-description">{translate("profile.loading")}</p>
                </section>
            </ProfileLayout>
        );
    }

    if (loadError) {
        return (
            <ProfileLayout translate={translate}>
                <section className="profile-card">
                    <p className="profile-error" role="alert">{translate("profile.errors.load")}</p>
                    <div className="profile-actions">
                        <button
                            type="button"
                            className="profile-button profile-button--primary"
                            onClick={handleRetryLoad}
                        >
                            {translate("profile.actions.retry")}
                        </button>
                    </div>
                </section>
            </ProfileLayout>
        );
    }

    const showOverview = savedProfile?.isCompleted && !isEditing;

    return (
        <ProfileLayout translate={translate}>
            {showOverview ? (
                <ConfirmedProfilePanel
                    profile={savedProfile}
                    videogames={catalogVideogames}
                    translate={translate}
                    onEdit={handleEdit}
                />
            ) : (
                <section className="profile-card" aria-labelledby="profile-form-title">
                    <h2 id="profile-form-title" className="profile-section-title">
                        {savedProfile?.isCompleted
                            ? translate("profile.form.editTitle")
                            : translate("profile.form.title")}
                    </h2>
                    <p className="profile-section-description">{translate("profile.form.description")}</p>
                    <ProfileField
                        id="profile-visible-name"
                        label={translate("profile.fields.visibleName")}
                        placeholder={translate("profile.placeholders.visibleName")}
                        value={profile.visibleName}
                        maxLength={MAX_VISIBLE_NAME_LENGTH}
                        error={formError !== null && profile.visibleName.trim() === "" ? formError : null}
                        onChange={(value) => handleFieldChange("visibleName", value)}
                    />
                    <ProfileField
                        id="profile-bio"
                        label={translate("profile.fields.bio")}
                        placeholder={translate("profile.placeholders.bio")}
                        value={profile.bio}
                        maxLength={MAX_BIO_LENGTH}
                        counterText={`${profile.bio.length}/${MAX_BIO_LENGTH}`}
                        error={null}
                        isMultiline
                        onChange={(value) => handleFieldChange("bio", value)}
                    />
                    <ProfileAvatarField
                        avatarUrl={profile.avatarUrl}
                        displayName={profile.visibleName || profile.username}
                        isUploading={isUploadingAvatar}
                        uploadError={avatarUploadError}
                        translate={translate}
                        onSelectFile={handleAvatarFileSelect}
                        onRemove={() => {
                            setAvatarUploadError(null);
                            handleFieldChange("avatarUrl", "");
                        }}
                    />
                    <fieldset className="profile-videogames">
                        <legend className="profile-label">{translate("profile.fields.videogames")}</legend>
                        <p className="profile-section-description">
                            {translate("profile.fields.videogamesHint", { count: MAX_VIDEOGAME_SELECTIONS })}
                        </p>
                        {catalogVideogames.length === 0 ? (
                            <p className="profile-section-description">{translate("profile.errors.noVideogames")}</p>
                        ) : (
                            <VideogameGrid
                                videogames={catalogVideogames}
                                selectedVideogames={profile.selectedVideogames}
                                onToggle={handleToggleVideogame}
                            />
                        )}
                    </fieldset>
                    {formError !== null && <p className="profile-error" role="alert">{formError}</p>}
                    {saveError !== null && <p className="profile-error" role="alert">{saveError}</p>}
                    <div className="profile-actions">
                        {savedProfile?.isCompleted && (
                            <button
                                type="button"
                                className="profile-button profile-button--secondary"
                                onClick={handleCancelEdit}
                                disabled={isSaving}
                            >
                                {translate("profile.actions.cancel")}
                            </button>
                        )}
                        <button
                            type="button"
                            className="profile-button profile-button--primary"
                            onClick={handleSave}
                            disabled={isSaving || isUploadingAvatar}
                        >
                            {isSaving ? translate("profile.actions.saving") : translate("profile.actions.save")}
                        </button>
                    </div>
                </section>
            )}

            <ProfilePosts
                userId={currentUserId}
                language={language}
                canEdit
                postsReloadTick={postsReloadTick}
                onSessionExpired={onSessionExpired}
            />
            <div className="profile-connections">
                <button
                    type="button"
                    className="profile-connections-button"
                    onClick={() => setOpenConnectionList("followers")}
                >
                    {translate("follows.counts", {
                        followers: connections.followers,
                        following: connections.following,
                    })}
                </button>
            </div>
            <GamerPreferencesSection language={language} onSessionExpired={onSessionExpired} />
            <AccountPrivacySection
                translate={translate}
                onSessionExpired={onSessionExpired}
                onOpenUserProfile={onOpenUserProfile}
                onRequestAccepted={() => setConnections((previous) => ({
                    ...previous,
                    followers: previous.followers + 1,
                }))}
            />
            {openConnectionList !== null && (
                <FollowListModal
                    userId={currentUserId}
                    displayName={savedProfile?.visibleName || translate("follows.selfBadge")}
                    currentUserId={currentUserId}
                    counts={connections}
                    translate={translate}
                    onClose={() => setOpenConnectionList(null)}
                    onOpenProfile={(userId) => {
                        setOpenConnectionList(null);
                        onOpenUserProfile(userId);
                    }}
                    onSessionExpired={onSessionExpired}
                    onUnfollow={() => setConnections((prev) => ({
                        ...prev,
                        followers: Math.max(0, prev.followers - 1),
                    }))}
                />
            )}
        </ProfileLayout>
    );
}

/**
 * Common layout of every profile screen: header plus the active panel.
 *
 * @param {Object} props - The component props.
 * @param {(key: string, values?: Object|null) => string} props.translate - The translation function.
 * @param {JSX.Element} props.children - The active profile panel.
 * @returns {JSX.Element} The rendered profile layout.
 */
function ProfileLayout({ translate, children }) {
    return (
        <div className="profile">
            <header className="profile-header">
                <h1 className="profile-title">{translate("profile.title")}</h1>
                <p className="profile-intro">{translate("profile.intro")}</p>
            </header>
            {children}
        </div>
    );
}

export default ProfileForm;
