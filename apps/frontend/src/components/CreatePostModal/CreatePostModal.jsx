import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "../../hooks/useTranslation.js";
import {
    ALLOWED_POST_IMAGE_TYPES,
    MAX_POST_IMAGE_BYTES,
    fetchVideogames,
} from "../../services/videogameService.js";
import {
    DEFAULT_MEDIA_LIMITS,
    fetchMediaLimits,
    resolveUploadErrorKey,
} from "../../services/mediaUploadService.js";
import { loadPostDraft, savePostDraft, clearPostDraft } from "../../services/postDraftService.js";
import {
    MAX_POST_IMAGES,
    MAX_POST_LENGTH,
    createPost,
    isRetryablePostError,
    uploadPostImage,
} from "../../services/postService.js";
import UserAvatar from "../UserAvatar/UserAvatar.jsx";
import "./CreatePostModal.css";

const RETRY_ATTEMPTS = 2;
const ACCEPTED_IMAGE_TYPES = ALLOWED_POST_IMAGE_TYPES.join(",");
const INAPPROPRIATE_CONTENT_ERROR_KEY = "inappropriateContent";

/**
 * Validates a selected image and returns a translation key when it is invalid.
 *
 * @param {File} file - File chosen by the user.
 * @returns {string|null} Translation key describing the problem, or null when valid.
 */
function getImageErrorKey(file, maxFileBytes = MAX_POST_IMAGE_BYTES) {
    if (!ALLOWED_POST_IMAGE_TYPES.includes(file.type)) {
        return "createPost.errors.imageType";
    }
    if (file.size <= 0 || file.size > maxFileBytes) {
        return "createPost.errors.imageSize";
    }
    return null;
}

/**
 * Maps a failed publish to the translation key shown to the user.
 *
 * @param {Object} error - Error thrown by the post service.
 * @returns {string} Translation key.
 */
function resolveSubmitErrorKey(error) {
    if ((typeof navigator !== "undefined" && !navigator.onLine) || error?.name === "TypeError") {
        return "common.networkError";
    }
    if (error?.errorKey === INAPPROPRIATE_CONTENT_ERROR_KEY) {
        return "moderation.inappropriateContentError";
    }
    if (error?.errorKey === "spamDetected") {
        return "moderation.spamDetectedError";
    }
    return resolveUploadErrorKey(error, "createPost.errors.submit");
}

/**
 * Executes an operation again once when the failure may be transient.
 *
 * @param {() => Promise<*>} operation - Async operation to run.
 * @returns {Promise<*>} Result of the operation.
 * @throws {Error} The last error when every attempt fails.
 */
async function runWithRetry(operation) {
    let lastError = null;
    for (let attempt = 0; attempt < RETRY_ATTEMPTS; attempt += 1) {
        try {
            return await operation();
        } catch (error) {
            lastError = error;
            if (!isRetryablePostError(error)) {
                break;
            }
        }
    }
    throw lastError;
}

/**
 * Inner dialog body mounted only while open so the form starts from a clean state.
 *
 * @param {Object} props - Component props.
 * @param {string} props.language - Active UI language code.
 * @param {Object} props.user - Signed-in account used for the composer avatar.
 * @param {Function} props.onClose - Callback invoked when the modal is dismissed.
 * @param {Function} props.onCreated - Callback invoked with the created post.
 * @returns {JSX.Element} The rendered modal dialog.
 */
function CreatePostModalContent({ language, user, community = null, onClose, onCreated }) {
    const translate = useTranslation(language);
    const titleId = useId();
    const contentId = useId();
    const videogameSelectId = useId();
    const communityVideogames = Array.isArray(community?.videogames)
        ? community.videogames
        : [];
    const [content, setContent] = useState("");
    const [images, setImages] = useState([]);
    const [isSpoiler, setIsSpoiler] = useState(false);
    const [videogameId, setVideogameId] = useState(() => (
        communityVideogames.length === 1 ? communityVideogames[0].id_videogame : ""
    ));
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState(null);
    const [imagesError, setImagesError] = useState(null);
    const [catalogVideogames, setCatalogVideogames] = useState([]);
    const [mediaLimits, setMediaLimits] = useState(DEFAULT_MEDIA_LIMITS);
    const [postId] = useState(() => crypto.randomUUID());
    const fileInputRef = useRef(null);
    const isPublishedRef = useRef(false);
    const contentRef = useRef("");
    const previewUrlsRef = useRef([]);

    useEffect(() => {
        let isActive = true;
        loadPostDraft().then((draft) => {
            if (isActive && draft !== null) {
                setContent(draft);
                contentRef.current = draft;
            }
        });
        return () => {
            isActive = false;
        };
    }, []);

    useEffect(() => {
        return () => {
            if (!isPublishedRef.current) {
                savePostDraft(contentRef.current);
            }
            previewUrlsRef.current.forEach((previewUrl) => URL.revokeObjectURL(previewUrl));
        };
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        fetchMediaLimits({ signal: controller.signal })
            .then((limits) => setMediaLimits(limits))
            .catch(() => {});
        return () => controller.abort();
    }, []);

    useEffect(() => {
        if (community) {
            return undefined;
        }
        let isActive = true;
        const controller = new AbortController();
        fetchVideogames({}, { signal: controller.signal })
            .then((list) => {
                if (isActive && Array.isArray(list)) {
                    setCatalogVideogames(list);
                }
            })
            .catch(() => {});
        return () => {
            isActive = false;
            controller.abort();
        };
    }, [community]);

    const selectableVideogames = community ? communityVideogames : catalogVideogames;

    useEffect(() => {
        function handleKeyDown(event) {
            if (event.key === "Escape" && !isSubmitting) {
                onClose();
            }
        }

        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [isSubmitting, onClose]);

    function handleOverlayClick(event) {
        if (event.target === event.currentTarget && !isSubmitting) {
            onClose();
        }
    }

    function handleAddImages(selectedFiles) {
        const maxImages = mediaLimits.maxPostImages || MAX_POST_IMAGES;
        const maxFileBytes = mediaLimits.maxFileBytes || MAX_POST_IMAGE_BYTES;
        const remainingSlots = maxImages - images.length;
        const candidateFiles = Array.from(selectedFiles).slice(0, remainingSlots);
        const nextImages = [];
        let errorKey = null;

        candidateFiles.forEach((file) => {
            const validationKey = getImageErrorKey(file, maxFileBytes);
            if (validationKey !== null) {
                errorKey = validationKey;
                return;
            }
            const previewUrl = URL.createObjectURL(file);
            previewUrlsRef.current.push(previewUrl);
            nextImages.push({
                key: crypto.randomUUID(),
                file,
                previewUrl,
                imageUrl: null,
            });
        });

        if (Array.from(selectedFiles).length > remainingSlots) {
            errorKey = "createPost.errors.maxImages";
        }

        setImages((previous) => [...previous, ...nextImages]);
        setImagesError(errorKey === null ? null : translate(errorKey, {
            count: maxImages,
            size: Math.max(1, Math.round(maxFileBytes / (1024 * 1024))),
        }));
    }

    function handleFileInputChange(event) {
        handleAddImages(event.target.files ?? []);
        event.target.value = "";
    }

    function handleRemoveImage(imageKey) {
        setImages((previous) => {
            const removedImage = previous.find((image) => image.key === imageKey);
            if (removedImage) {
                URL.revokeObjectURL(removedImage.previewUrl);
                previewUrlsRef.current = previewUrlsRef.current
                    .filter((previewUrl) => previewUrl !== removedImage.previewUrl);
            }
            return previous.filter((image) => image.key !== imageKey);
        });
        setImagesError(null);
    }

    async function ensureImagesUploaded() {
        return Promise.all(images.map(async (image) => {
            if (image.imageUrl) {
                return image.imageUrl;
            }
            const imageUrl = await runWithRetry(() => uploadPostImage(postId, image.file));
            setImages((previous) => previous.map((item) => (
                item.key === image.key ? { ...item, imageUrl } : item
            )));
            return imageUrl;
        }));
    }

    async function handleSubmit(event) {
        event.preventDefault();
        if (isSubmitting) {
            return;
        }
        if (content.trim() === "" && images.length === 0) {
            setSubmitError(translate("createPost.errors.required"));
            return;
        }
        if (!videogameId) {
            setSubmitError(translate("createPost.communityVideogameRequired"));
            return;
        }

        setIsSubmitting(true);
        setSubmitError(null);

        try {
            const imageUrls = await ensureImagesUploaded();
            const post = await runWithRetry(() => createPost({
                postId,
                content,
                imageUrls,
                isSpoiler,
                communityId: community?.id_community ?? null,
                videogameId,
            }));
            isPublishedRef.current = true;
            await clearPostDraft();
            onCreated(post);
        } catch (error) {
            console.error("CreatePostModal.submit", error);
            setSubmitError(translate(resolveSubmitErrorKey(error)));
            setIsSubmitting(false);
        }
    }

    const isPublishDisabled = isSubmitting
        || (content.trim() === "" && images.length === 0)
        || !videogameId;

    return (
        <div
            className="create-post-overlay"
            onClick={handleOverlayClick}
            role="presentation"
        >
            <div
                className="create-post-card"
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
            >
                <header className="create-post-header">
                    <h2 id={titleId} className="create-post-title">
                        {translate("createPost.title")}
                    </h2>
                    <button
                        type="button"
                        className="create-post-close"
                        onClick={onClose}
                        disabled={isSubmitting}
                        aria-label={translate("createPost.close")}
                    >
                        ✕
                    </button>
                </header>

                <form className="create-post-form" onSubmit={handleSubmit}>
                    <div className="create-post-community-box">
                        {community && (
                            <div className="create-post-community-badge">
                                {translate("createPost.communityPostingIn", {
                                    name: community.name,
                                })}
                            </div>
                        )}
                        <div className="create-post-community-game">
                            <label
                                htmlFor={videogameSelectId}
                                className="create-post-community-label"
                            >
                                {translate("createPost.communityVideogameLabel")}
                            </label>
                            <select
                                id={videogameSelectId}
                                className="create-post-community-select"
                                value={videogameId}
                                onChange={(event) => {
                                    setVideogameId(event.target.value);
                                    if (submitError) {
                                        setSubmitError(null);
                                    }
                                }}
                                disabled={isSubmitting || selectableVideogames.length === 0}
                            >
                                <option value="">
                                    {selectableVideogames.length === 0
                                        ? translate("createPost.communityNoGames")
                                        : translate("createPost.communityVideogamePlaceholder")}
                                </option>
                                {selectableVideogames.map((game) => (
                                    <option key={game.id_videogame} value={game.id_videogame}>
                                        {game.name}
                                    </option>
                                ))}
                            </select>
                        </div>
                    </div>

                    <div className="create-post-author">
                        <UserAvatar
                            name={user.displayName || user.username}
                            photoUrl={user.avatarUrl}
                            className="create-post-avatar"
                        />
                        <label htmlFor={contentId} className="create-post-sr-only">
                            {translate("createPost.textLabel")}
                        </label>
                        <textarea
                            id={contentId}
                            className="create-post-textarea"
                            rows={5}
                            maxLength={MAX_POST_LENGTH}
                            value={content}
                            placeholder={translate("createPost.placeholder")}
                            onChange={(event) => {
                                setContent(event.target.value);
                                contentRef.current = event.target.value;
                                if (submitError) {
                                    setSubmitError(null);
                                }
                            }}
                            disabled={isSubmitting}
                        />
                    </div>

                    <div className="create-post-counter">
                        {translate("createPost.charCount", {
                            current: content.length,
                            max: MAX_POST_LENGTH,
                        })}
                    </div>

                    {images.length > 0 && (
                        <ul className="create-post-images">
                            {images.map((image) => (
                                <li key={image.key} className="create-post-image-item">
                                    <img
                                        src={image.previewUrl}
                                        alt={translate("createPost.imageAlt")}
                                        className="create-post-image"
                                    />
                                    <button
                                        type="button"
                                        className="create-post-image-remove"
                                        onClick={() => handleRemoveImage(image.key)}
                                        disabled={isSubmitting}
                                        aria-label={translate("createPost.removeImage")}
                                    >
                                        ✕
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}

                    <input
                        ref={fileInputRef}
                        id="create-post-image-file"
                        type="file"
                        accept={ACCEPTED_IMAGE_TYPES}
                        multiple
                        className="create-post-sr-only"
                        onChange={handleFileInputChange}
                        disabled={isSubmitting}
                    />

                    <div className="create-post-attachments">
                        <button
                            type="button"
                            className="create-post-attach"
                            onClick={() => fileInputRef.current?.click()}
                            disabled={
                                isSubmitting
                                || images.length >= (mediaLimits.maxPostImages || MAX_POST_IMAGES)
                                || mediaLimits.availableStorageBytes <= 0
                            }
                        >
                            {translate("createPost.addImages", {
                                count: mediaLimits.maxPostImages || MAX_POST_IMAGES,
                            })}
                        </button>
                        <label className="create-post-spoiler">
                            <input
                                type="checkbox"
                                checked={isSpoiler}
                                onChange={(event) => setIsSpoiler(event.target.checked)}
                                disabled={isSubmitting}
                            />
                            <span>{translate("createPost.spoiler")}</span>
                        </label>
                    </div>

                    <p className="create-post-media-hint">
                        {mediaLimits.availableStorageBytes <= 0
                            ? translate("createPost.errors.storageFull")
                            : translate("createPost.mediaLimitsHint", {
                                count: mediaLimits.maxPostImages || MAX_POST_IMAGES,
                                size: Math.max(
                                    1,
                                    Math.round((mediaLimits.maxFileBytes || MAX_POST_IMAGE_BYTES) / (1024 * 1024))
                                ),
                            })}
                    </p>

                    {imagesError && (
                        <p className="create-post-error" role="alert">{imagesError}</p>
                    )}

                    {submitError && (
                        <p className="create-post-error" role="alert">{submitError}</p>
                    )}

                    <footer className="create-post-footer">
                        <button
                            type="button"
                            className="create-post-btn create-post-btn--outline"
                            onClick={onClose}
                            disabled={isSubmitting}
                        >
                            {translate("createPost.cancel")}
                        </button>
                        <button
                            type="submit"
                            className="create-post-btn create-post-btn--primary"
                            disabled={isPublishDisabled}
                        >
                            {isSubmitting
                                ? translate("createPost.publishing")
                                : translate("createPost.publish")}
                        </button>
                    </footer>
                </form>
            </div>
        </div>
    );
}

/**
 * Modal for creating text and image posts from any view of the app.
 *
 * @param {Object} props - Component props.
 * @param {boolean} props.isOpen - Whether the modal is visible.
 * @param {string} props.language - Active UI language code.
 * @param {Object} props.user - Signed-in account used for the composer avatar.
 * @param {Function} props.onClose - Callback invoked when the modal is dismissed.
 * @param {Function} props.onCreated - Callback invoked with the created post.
 * @returns {JSX.Element|null} The rendered modal dialog or null when closed.
 */
function CreatePostModal({ isOpen, language, user, community = null, onClose, onCreated }) {
    if (!isOpen) {
        return null;
    }

    return (
        <CreatePostModalContent
            language={language}
            user={user}
            community={community}
            onClose={onClose}
            onCreated={onCreated}
        />
    );
}

export default CreatePostModal;
