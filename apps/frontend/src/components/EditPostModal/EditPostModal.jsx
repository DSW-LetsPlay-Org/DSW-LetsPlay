import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "../../hooks/useTranslation.js";
import { resolveMediaUrl } from "../../services/apiConfig.js";
import { ALLOWED_POST_IMAGE_TYPES, MAX_POST_IMAGE_BYTES } from "../../services/videogameService.js";
import {
    MAX_POST_IMAGES,
    MAX_POST_LENGTH,
    isRetryablePostError,
    updatePost,
    uploadPostImage,
} from "../../services/postService.js";
import UserAvatar from "../UserAvatar/UserAvatar.jsx";
import "../CreatePostModal/CreatePostModal.css";

const RETRY_ATTEMPTS = 2;
const ACCEPTED_IMAGE_TYPES = ALLOWED_POST_IMAGE_TYPES.join(",");
const INAPPROPRIATE_CONTENT_ERROR_KEY = "inappropriateContent";

/**
 * Validates a selected image and returns a translation key when it is invalid.
 *
 * @param {File} file - File chosen by the user.
 * @returns {string|null} Translation key describing the problem, or null when valid.
 */
function getImageErrorKey(file) {
    if (!ALLOWED_POST_IMAGE_TYPES.includes(file.type)) {
        return "editPost.errors.imageType";
    }
    if (file.size <= 0 || file.size > MAX_POST_IMAGE_BYTES) {
        return "editPost.errors.imageSize";
    }
    return null;
}

/**
 * Maps a failed update to the translation key shown to the user.
 *
 * @param {Object} error - Error thrown by the post service.
 * @returns {string} Translation key.
 */
function resolveSubmitErrorKey(error) {
    if (error?.errorKey === INAPPROPRIATE_CONTENT_ERROR_KEY) {
        return "moderation.inappropriateContentError";
    }
    if (error?.status === 403) {
        return "editPost.errors.windowExpired";
    }
    return "editPost.errors.submit";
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
 * Builds the initial image list from the post returned by the API.
 *
 * @param {Object} post - Post being edited.
 * @returns {Array<Object>} Editable image entries.
 */
function buildInitialImages(post) {
    const imageUrls = Array.isArray(post.image_urls) ? post.image_urls : [];
    return imageUrls.map((imageUrl) => ({
        key: crypto.randomUUID(),
        file: null,
        previewUrl: resolveMediaUrl(imageUrl),
        imageUrl,
    }));
}

/**
 * Modal for editing a post's text, spoiler flag and images.
 *
 * @param {Object} props - Component props.
 * @param {Object} props.post - Post being edited.
 * @param {string} props.language - Active UI language code.
 * @param {Function} props.onClose - Callback invoked when the modal is dismissed.
 * @param {Function} props.onUpdated - Callback invoked with the updated post.
 * @param {Function} [props.onSessionExpired] - Called when the session has expired.
 * @returns {JSX.Element} The rendered modal dialog.
 */
function EditPostModal({ post, language, onClose, onUpdated, onSessionExpired }) {
    const translate = useTranslation(language);
    const titleId = useId();
    const contentId = useId();
    const fileInputId = useId();
    const [content, setContent] = useState(() => post.content ?? "");
    const [images, setImages] = useState(() => buildInitialImages(post));
    const [isSpoiler, setIsSpoiler] = useState(() => Boolean(post.is_spoiler));
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [submitError, setSubmitError] = useState(null);
    const [imagesError, setImagesError] = useState(null);
    const fileInputRef = useRef(null);
    const previewUrlsRef = useRef([]);

    useEffect(() => {
        return () => {
            previewUrlsRef.current.forEach((previewUrl) => URL.revokeObjectURL(previewUrl));
        };
    }, []);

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
        const remainingSlots = MAX_POST_IMAGES - images.length;
        const candidateFiles = Array.from(selectedFiles).slice(0, remainingSlots);
        const nextImages = [];
        let errorKey = null;

        candidateFiles.forEach((file) => {
            const validationKey = getImageErrorKey(file);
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
            errorKey = "editPost.errors.maxImages";
        }

        setImages((previous) => [...previous, ...nextImages]);
        setImagesError(errorKey === null ? null : translate(errorKey, {
            count: MAX_POST_IMAGES,
            size: MAX_POST_IMAGE_BYTES / (1024 * 1024),
        }));
    }

    function handleFileInputChange(event) {
        handleAddImages(event.target.files ?? []);
        event.target.value = "";
    }

    function handleRemoveImage(imageKey) {
        setImages((previous) => {
            const removedImage = previous.find((image) => image.key === imageKey);
            if (removedImage?.file) {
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
            const imageUrl = await runWithRetry(() => uploadPostImage(post.id_post, image.file));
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
            setSubmitError(translate("editPost.errors.required"));
            return;
        }

        setIsSubmitting(true);
        setSubmitError(null);

        try {
            const imageUrls = await ensureImagesUploaded();
            const updatedPost = await runWithRetry(() => updatePost(post.id_post, {
                content,
                imageUrls,
                isSpoiler,
            }));
            onUpdated(updatedPost);
        } catch (error) {
            if (error?.status === 401) {
                onSessionExpired?.();
                return;
            }
            console.error("EditPostModal.submit", error);
            setSubmitError(translate(resolveSubmitErrorKey(error)));
            setIsSubmitting(false);
        }
    }

    const authorName = post.author_display_name || post.author_username || "";
    const isSaveDisabled = isSubmitting || (content.trim() === "" && images.length === 0);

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
                        {translate("editPost.title")}
                    </h2>
                    <button
                        type="button"
                        className="create-post-close"
                        onClick={onClose}
                        disabled={isSubmitting}
                        aria-label={translate("editPost.close")}
                    >
                        ✕
                    </button>
                </header>

                <form className="create-post-form" onSubmit={handleSubmit}>
                    <div className="create-post-author">
                        <UserAvatar
                            name={authorName}
                            photoUrl={post.author_profile_photo_url}
                            className="create-post-avatar"
                        />
                        <label htmlFor={contentId} className="create-post-sr-only">
                            {translate("editPost.textLabel")}
                        </label>
                        <textarea
                            id={contentId}
                            className="create-post-textarea"
                            rows={5}
                            maxLength={MAX_POST_LENGTH}
                            value={content}
                            placeholder={translate("editPost.placeholder")}
                            onChange={(event) => {
                                setContent(event.target.value);
                                if (submitError) {
                                    setSubmitError(null);
                                }
                            }}
                            disabled={isSubmitting}
                        />
                    </div>

                    <div className="create-post-counter">
                        {translate("editPost.charCount", {
                            current: content.length,
                            max: MAX_POST_LENGTH,
                        })}
                    </div>

                    {images.length > 0 && (
                        <ul className="create-post-images">
                            {images.map((image, index) => (
                                <li key={image.key} className="create-post-image-item">
                                    <img
                                        src={image.previewUrl}
                                        alt={translate("editPost.imageAlt", { index: index + 1 })}
                                        className="create-post-image"
                                    />
                                    <button
                                        type="button"
                                        className="create-post-image-remove"
                                        onClick={() => handleRemoveImage(image.key)}
                                        disabled={isSubmitting}
                                        aria-label={translate("editPost.removeImage")}
                                    >
                                        ✕
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}

                    <input
                        ref={fileInputRef}
                        id={fileInputId}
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
                            disabled={isSubmitting || images.length >= MAX_POST_IMAGES}
                        >
                            {translate("editPost.addImages", { count: MAX_POST_IMAGES })}
                        </button>
                        <label className="create-post-spoiler">
                            <input
                                type="checkbox"
                                checked={isSpoiler}
                                onChange={(event) => setIsSpoiler(event.target.checked)}
                                disabled={isSubmitting}
                            />
                            <span>{translate("editPost.spoiler")}</span>
                        </label>
                    </div>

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
                            {translate("editPost.cancel")}
                        </button>
                        <button
                            type="submit"
                            className="create-post-btn create-post-btn--primary"
                            disabled={isSaveDisabled}
                        >
                            {isSubmitting
                                ? translate("editPost.saving")
                                : translate("editPost.save")}
                        </button>
                    </footer>
                </form>
            </div>
        </div>
    );
}

export default EditPostModal;
