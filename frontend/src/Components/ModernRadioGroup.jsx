import React, { useId } from "react";
import "../App.css";

const getOptionTone = (option) => {
  const normalized = String(option || "").trim().toLowerCase();
  if (normalized === "yes") return "positive";
  if (normalized === "no") return "negative";
  if (normalized === "sometimes") return "warning";
  if (normalized === "n/a" || normalized === "na") return "neutral";
  return "brand";
};

const ModernRadioGroup = ({
  value,
  onChange,
  options = ["Yes", "No", "Sometimes", "N/A"],
  onCustomChange,
  name,
  disabled = false,
}) => {
  const generatedName = useId();
  const groupName = name || `radio-group-${generatedName}`;

  return (
    <div role="radiogroup" className="modern-radio-group">
      {options.map((option) => {
        const isChecked = value === option;
        const tone = getOptionTone(option);
        return (
          <label
            key={option}
            data-tone={tone}
            data-checked={isChecked ? "true" : "false"}
            className={`radio-label ${isChecked ? "radio-label-checked" : ""} ${
              disabled ? "radio-label-disabled" : ""
            }`}
          >
            <input
              type="radio"
              name={groupName}
              value={option}
              checked={isChecked}
              disabled={disabled}
              onChange={() => {
                if (disabled) return;
                onChange?.(option);
                onCustomChange?.(option);
              }}
              className="radio-input"
            />
            <span className="radio-indicator" aria-hidden="true" />
            <span className="radio-text">{option}</span>
          </label>
        );
      })}
    </div>
  );
};

export default ModernRadioGroup;
