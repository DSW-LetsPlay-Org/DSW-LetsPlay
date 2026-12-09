import { useTranslation } from "../../hooks/useTranslation.js";
import "./PostReviewNotice.css";

/**
 * Placeholder shown in place of a post's content while the post is under review.
 *
 * @param {Object} props - Component props.
 * @param {string} props.language - Active UI language code.
 * @returns {JSX.Element} Review notice that replaces the censored content.
 */
function PostReviewNotice({ language }) {
    const translate = useTranslation(language);

    return (
        <p className="post-review-notice" role="note">
            {translate("moderation.postReview.notice")}
        </p>
    );
}

export default PostReviewNotice;
