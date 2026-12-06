import React, { forwardRef, useEffect, useRef, useState } from "react";
import { Eye, EyeOff, Check, Minus } from "lucide-react";
import { Select, Option } from "./Select";
import { sanitizeEmail } from "../../Utils/email";

export { Select, Option };

export const Input = forwardRef(
  ({ size = "middle", className = "", error, onChange, onBlur, value, defaultValue, ...props }, ref) => {
    const sizeClasses = {
      small: "h-8 py-1 px-2.5 text-xs",
      middle: "h-9 py-1.5 px-3 text-sm",
      large: "h-10 py-2 px-3.5 text-sm",
    };

    const isEmailField =
      props.type === "email" ||
      String(props.name || "").toLowerCase() === "email" ||
      String(props.autoComplete || "").toLowerCase() === "email";

    const cleanEventEmail = (e) => {
      if (!isEmailField || !e?.target || typeof e.target.value !== "string") return false;
      const clipped = sanitizeEmail(e.target.value);
      if (clipped !== e.target.value) {
        e.target.value = clipped;
        return true;
      }
      return false;
    };

    const handleChange = (e) => {
      cleanEventEmail(e);
      onChange?.(e);
    };

    const handleBlur = (e) => {
      if (cleanEventEmail(e)) {
        onChange?.(e);
      }
      onBlur?.(e);
    };

    const normalizedValue =
      isEmailField && typeof value === "string" ? sanitizeEmail(value) : value;
    const normalizedDefaultValue =
      isEmailField && typeof defaultValue === "string"
        ? sanitizeEmail(defaultValue)
        : defaultValue;

    return (
      <input
        ref={ref}
        value={normalizedValue}
        defaultValue={normalizedDefaultValue}
        onChange={handleChange}
        onBlur={handleBlur}
        className={`w-full rounded-lg border bg-white text-gray-900 shadow-xs transition-all placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#1a4d2e]/15 disabled:bg-gray-50 disabled:text-gray-400 disabled:cursor-not-allowed ${
          error ? "border-red-500 focus:border-red-500" : "border-gray-300 focus:border-[#1a4d2e] hover:border-gray-400"
        } ${sizeClasses[size] || sizeClasses.middle} ${className}`}
        {...props}
      />
    );
  }
);

export const AutoExpandingTextArea = forwardRef(
  (
    {
      rows = 1,
      minRows = 1,
      maxRows = 12,
      autoSize = true,
      className = "",
      error,
      value,
      defaultValue,
      onChange,
      onInput,
      style = {},
      ...props
    },
    ref
  ) => {
    const innerRef = useRef(null);

    const setMergedRef = (el) => {
      innerRef.current = el;
      if (typeof ref === "function") ref(el);
      else if (ref) ref.current = el;
    };

    const adjustHeight = () => {
      const el = innerRef.current;
      if (!el || !autoSize) return;
      el.style.height = "auto";
      const computedMinRows =
        typeof autoSize === "object" && autoSize.minRows ? autoSize.minRows : minRows;
      const computedMaxRows =
        typeof autoSize === "object" && autoSize.maxRows ? autoSize.maxRows : maxRows;
      const minHeight = computedMinRows * 22 + 10;
      const maxHeight = computedMaxRows ? computedMaxRows * 22 + 10 : Infinity;
      const newHeight = Math.min(Math.max(el.scrollHeight, minHeight), maxHeight);
      el.style.height = `${newHeight}px`;
      el.style.overflowY = el.scrollHeight > maxHeight ? "auto" : "hidden";
    };

    useEffect(() => {
      adjustHeight();
      const raf = requestAnimationFrame(adjustHeight);
      return () => cancelAnimationFrame(raf);
    }, [value, defaultValue]);

    return (
      <textarea
        ref={setMergedRef}
        rows={rows}
        value={value}
        defaultValue={defaultValue}
        onChange={(e) => {
          onChange?.(e);
          adjustHeight();
        }}
        onInput={(e) => {
          onInput?.(e);
          adjustHeight();
        }}
        style={{
          ...style,
          resize: autoSize ? "none" : (style.resize || "vertical"),
          overflowY: "hidden",
        }}
        className={`w-full rounded-lg border bg-white p-2.5 text-sm text-gray-900 shadow-xs transition-colors placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#1a4d2e]/15 disabled:bg-gray-50 disabled:text-gray-400 disabled:cursor-not-allowed ${
          error ? "border-red-500 focus:border-red-500" : "border-gray-300 focus:border-[#1a4d2e] hover:border-gray-400"
        } ${className}`}
        {...props}
      />
    );
  }
);

Input.TextArea = AutoExpandingTextArea;

Input.Password = forwardRef(({ size = "middle", className = "", ...props }, ref) => {
  const [show, setShow] = useState(false);
  return (
    <div className="relative flex items-center w-full">
      <Input
        ref={ref}
        size={size}
        type={show ? "text" : "password"}
        className={`pr-10 ${className}`}
        {...props}
      />
      <button
        type="button"
        onClick={() => setShow((prev) => !prev)}
        aria-pressed={show}
        aria-label={show ? "Hide password" : "Show password"}
        style={{ transform: "none" }}
        className="absolute inset-y-0 right-1.5 my-auto inline-flex h-7 w-7 items-center justify-center rounded-md p-0 text-stone-400 hover:bg-stone-100 hover:text-stone-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1a4d2e]/25 transition-colors"
      >
        {show ? <EyeOff className="w-4 h-4 shrink-0" /> : <Eye className="w-4 h-4 shrink-0" />}
      </button>
    </div>
  );
});

export const TextArea = Input.TextArea;
export const Password = Input.Password;

export const InputNumber = forwardRef(
  ({ size = "middle", className = "", value, onChange, error, ...props }, ref) => {
    const innerRef = useRef(null);

    const setMergedRef = (el) => {
      innerRef.current = el;
      if (typeof ref === "function") ref(el);
      else if (ref) ref.current = el;
    };

    useEffect(() => {
      const el = innerRef.current;
      if (!el) return;
      if (el.validity?.badInput) return;

      const isEmptyValue = value === null || value === undefined || value === "";
      if (isEmptyValue) {
        if (el.value !== "") {
          el.value = "";
        }
        return;
      }

      const numVal = Number(value);
      if (Number.isNaN(numVal)) {
        return;
      }

      if (el.value === "" || Number(el.value) !== numVal) {
        el.value = String(numVal);
      }
    }, [value]);

    const handleChange = (e) => {
      const raw = e.target.value;
      if (raw === "") {
        if (e.target.validity?.badInput) {
          return;
        }
        onChange?.(null);
        return;
      }
      const parsed = Number(raw);
      onChange?.(Number.isNaN(parsed) ? null : parsed);
    };

    return (
      <Input
        ref={setMergedRef}
        type="number"
        size={size}
        error={error}
        defaultValue={
          value !== null && value !== undefined && !Number.isNaN(Number(value))
            ? String(value)
            : ""
        }
        onChange={handleChange}
        className={className}
        {...props}
      />
    );
  }
);
InputNumber.displayName = "CustomInputNumber";

export const Switch = forwardRef(
  (
    {
      checked = false,
      onChange,
      disabled = false,
      checkedChildren,
      unCheckedChildren,
      className = "",
      size = "middle",
      error: _error,
      ...props
    },
    ref
  ) => {
    const isSmall = size === "small";
    const labelText = checked ? checkedChildren : unCheckedChildren;

    const trackWidth = isSmall ? 32 : 44;
    const trackHeight = isSmall ? 18 : 24;
    const knobSize = isSmall ? 14 : 20;
    const padding = 2;
    const translateX = trackWidth - knobSize - padding * 2; // exactly 20px for middle, 14px for small

    return (
      <div
        className={`inline-flex items-center gap-2 select-none ${
          disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer"
        } ${className}`}
        onClick={() => !disabled && onChange?.(!checked)}
      >
        <button
          ref={ref}
          type="button"
          role="switch"
          aria-checked={checked}
          disabled={disabled}
          onClick={(e) => {
            e.stopPropagation();
            if (!disabled) onChange?.(!checked);
          }}
          className={`relative inline-flex items-center shrink-0 cursor-pointer rounded-full transition-colors duration-200 ease-in-out focus:outline-none disabled:cursor-not-allowed ${
            isSmall ? "w-8 h-[18px]" : "w-11 h-6"
          }`}
          style={{
            width: `${trackWidth}px`,
            height: `${trackHeight}px`,
            minWidth: `${trackWidth}px`,
            minHeight: `${trackHeight}px`,
            padding: `${padding}px`,
            borderRadius: "9999px",
            backgroundColor: checked ? "#1a4d2e" : "#e5e7eb",
            border: "0",
            outline: "none",
            boxShadow: checked
              ? "0 0 0 1px rgba(26,77,46,0.15)"
              : "inset 0 0 0 1px rgba(0,0,0,0.06)",
            boxSizing: "border-box",
            lineHeight: 0,
            appearance: "none",
            WebkitAppearance: "none",
          }}
          {...props}
        >
          <span
            className="pointer-events-none inline-block rounded-full bg-white transition-transform duration-200 ease-in-out"
            style={{
              width: `${knobSize}px`,
              height: `${knobSize}px`,
              minWidth: `${knobSize}px`,
              minHeight: `${knobSize}px`,
              borderRadius: "9999px",
              backgroundColor: "#ffffff",
              boxShadow:
                "0 1px 3px 0 rgba(0, 0, 0, 0.2), 0 1px 2px -1px rgba(0, 0, 0, 0.1)",
              transform: checked ? `translateX(${translateX}px)` : "translateX(0px)",
              flexShrink: 0,
            }}
          />
        </button>
        {labelText && (
          <span
            className={`text-xs font-semibold tracking-tight transition-colors ${
              checked ? "text-[#1a4d2e]" : "text-gray-500"
            }`}
          >
            {labelText}
          </span>
        )}
      </div>
    );
  }
);

export const Checkbox = forwardRef(
  (
    {
      checked,
      defaultChecked,
      indeterminate = false,
      onChange,
      children,
      label,
      disabled = false,
      size = "middle",
      error: _error,
      className = "",
      ...props
    },
    ref
  ) => {
    const innerRef = useRef(null);

    const setMergedRef = (el) => {
      innerRef.current = el;
      if (typeof ref === "function") ref(el);
      else if (ref) ref.current = el;
    };

    useEffect(() => {
      if (innerRef.current) {
        innerRef.current.indeterminate = Boolean(indeterminate);
      }
    }, [indeterminate]);

    const isChecked = Boolean(checked);

    const sizeStyles = {
      small: {
        box: "w-3.5 h-3.5 rounded",
        icon: "w-2.5 h-2.5 stroke-[3]",
        text: "text-xs",
      },
      middle: {
        box: "w-4 h-4 rounded-md",
        icon: "w-3 h-3 stroke-[3]",
        text: "text-sm",
      },
      large: {
        box: "w-5 h-5 rounded-md",
        icon: "w-3.5 h-3.5 stroke-[3]",
        text: "text-base",
      },
    };

    const sizeKey = sizeStyles[size] ? size : "middle";
    const currentSize = sizeStyles[sizeKey];
    const content = children || label;

    return (
      <label
        className={`dlf-custom-checkbox inline-flex items-center gap-2.5 select-none transition-opacity ${
          disabled ? "opacity-50 cursor-not-allowed" : "cursor-pointer group"
        } ${className}`}
      >
        <span className="dlf-checkbox-wrapper relative inline-flex items-center justify-center shrink-0">
          <input
            ref={setMergedRef}
            type="checkbox"
            checked={checked}
            defaultChecked={defaultChecked}
            disabled={disabled}
            onChange={(e) => onChange?.(e)}
            className="sr-only peer"
            {...props}
          />
          <span
            className={`dlf-checkbox-box size-${sizeKey} ${currentSize.box} inline-flex items-center justify-center shrink-0 border transition-all duration-150 ease-out shadow-2xs peer-focus-visible:ring-2 peer-focus-visible:ring-[#1a4d2e]/30 peer-focus-visible:ring-offset-1 ${
              isChecked || indeterminate
                ? "bg-[#1a4d2e] border-[#1a4d2e] text-white"
                : "bg-white border-stone-300 group-hover:border-[#1a4d2e]"
            }`}
          >
            {indeterminate ? (
              <Minus className={currentSize.icon} />
            ) : isChecked ? (
              <Check className={currentSize.icon} />
            ) : null}
          </span>
        </span>
        {content && (
          <span
            className={`${currentSize.text} font-medium text-stone-700 leading-snug transition-colors ${
              !disabled ? "group-hover:text-stone-900" : ""
            }`}
          >
            {content}
          </span>
        )}
      </label>
    );
  }
);

Checkbox.displayName = "CustomCheckbox";

Checkbox.Group = ({
  options = [],
  value = [],
  onChange,
  disabled = false,
  className = "flex flex-wrap items-center gap-4",
  size = "middle",
}) => {
  const currentValues = Array.isArray(value) ? value : [];

  const handleToggle = (optValue, isChecked) => {
    const next = isChecked
      ? [...currentValues, optValue]
      : currentValues.filter((v) => v !== optValue);
    onChange?.(next);
  };

  return (
    <div className={className}>
      {options.map((opt) => {
        const val = typeof opt === "object" ? opt.value : opt;
        const lbl = typeof opt === "object" ? opt.label : opt;
        const optDisabled = disabled || (typeof opt === "object" && opt.disabled);
        const checked = currentValues.includes(val);

        return (
          <Checkbox
            key={String(val)}
            checked={checked}
            disabled={optDisabled}
            size={size}
            onChange={(e) => handleToggle(val, e.target.checked)}
          >
            {lbl}
          </Checkbox>
        );
      })}
    </div>
  );
};

export const Radio = forwardRef(
  ({ value, checked, onChange, children, disabled = false, error: _error, className = "", ...props }, ref) => {
    return (
      <label className={`inline-flex items-center gap-2 cursor-pointer ${disabled ? "opacity-50 cursor-not-allowed" : ""} ${className}`}>
        <input
          ref={ref}
          type="radio"
          value={value}
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange?.(e)}
          className="h-4 w-4 border-gray-300 text-brand-800 focus:ring-brand-500"
          {...props}
        />
        {children && <span className="text-sm text-gray-700">{children}</span>}
      </label>
    );
  }
);

Radio.Group = ({
  value,
  onChange,
  children,
  className = "",
  options,
  error: _error,
  size: _size,
  optionType: _optionType,
  buttonStyle: _buttonStyle,
  ...props
}) => {
  return (
    <div className={`flex flex-wrap items-center gap-4 ${className}`} {...props}>
      {options
        ? options.map((opt) => {
            const val = typeof opt === "object" ? opt.value : opt;
            const lbl = typeof opt === "object" ? opt.label : opt;
            return (
              <Radio
                key={val}
                value={val}
                checked={value === val}
                onChange={() => onChange?.({ target: { value: val } })}
              >
                {lbl}
              </Radio>
            );
          })
        : React.Children.map(children, (child) => {
            if (!React.isValidElement(child)) return child;
            return React.cloneElement(child, {
              checked: child.props.value === value,
              onChange: (e) => onChange?.(e),
            });
          })}
    </div>
  );
};
