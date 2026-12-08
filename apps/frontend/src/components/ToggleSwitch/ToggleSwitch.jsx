import "./ToggleSwitch.css";

/**
 * Accessible switch that toggles a boolean setting and shows its own label.
 *
 * @param {Object} props - The component props.
 * @param {boolean} props.isChecked - Whether the switch is on.
 * @param {(isChecked: boolean) => void} props.onChange - Called with the requested value.
 * @param {string} props.label - Visible text that names the switch.
 * @param {boolean} [props.isDisabled] - Whether the switch cannot be used.
 * @returns {JSX.Element} The rendered switch.
 * @example
 * <ToggleSwitch isChecked={isEnabled} onChange={handleToggle} label="New message alerts" />
 */
function ToggleSwitch({ isChecked, onChange, label, isDisabled = false }) {
    const className = isChecked ? "toggle-switch toggle-switch--on" : "toggle-switch";

    return (
        <button
            type="button"
            role="switch"
            aria-checked={isChecked}
            className={className}
            disabled={isDisabled}
            onClick={() => onChange(!isChecked)}
        >
            <span className="toggle-switch-track" aria-hidden="true">
                <span className="toggle-switch-thumb" />
            </span>
            <span className="toggle-switch-label">{label}</span>
        </button>
    );
}

export default ToggleSwitch;
