# DLF Evaluation System — Agent Core Guidelines & Development Laws

> **CRITICAL PROTOCOL**: Every agent, assistant, or automated system working on this project must strictly and unconditionally adhere to the six core laws documented below. These instructions apply to every single prompt, feature, refactoring, component, and code modification without exception.

---

## 1. Always Use Custom `<Select>` and `<Option>` (Never Native `<select>`)
- **Strict Prohibition**: NEVER write or render native HTML `<select>` or `<option>` tags in any UI component, modal, drawer, table, or form.
- **Mandatory Component**: Always import and use the project's pre-built custom select component:
  ```jsx
  import { Select, Option } from "Components/UI"; // or relative path, e.g., "../../Components/UI"
  ```
- **Usage Patterns**:
  - **Single Select**: `<Select value={val} onChange={handleChange} options={optionsList} placeholder="Select an option" />`
  - **Multi-Select**: `<Select mode="multiple" value={selectedVals} onChange={handleMultiChange} options={optionsList} />`
  - **Searchable**: `<Select showSearch optionFilterProp="label" ... />`
- **Benefits**: Consistent keyboard navigation, click-outside dismissal, dark/light theme accuracy, search filtering, and responsive dropdown placement.

---

## 2. Always Use Custom `<Switch>` (Never Ad-hoc Toggles or Checkboxes for Switches)
- **Strict Prohibition**: NEVER build ad-hoc toggle switches using custom divs (e.g., `w-8 h-4.5 rounded-full ...`), and NEVER use checkboxes styled to look like toggles.
- **Mandatory Component**: Always import and use the custom `<Switch>` component:
  ```jsx
  import { Switch } from "Components/UI"; // or relative path
  ```
- **Usage Patterns**:
  - Standard toggle: `<Switch checked={isActive} onChange={(checked) => setIsActive(checked)} />`
  - Compact size: `<Switch size="small" checked={isEnabled} onChange={handleToggle} />`
  - With child labels: `<Switch checked={isPublic} onChange={setIsPublic} checkedChildren="Public" unCheckedChildren="Private" />`
- **Benefits**: Exact pixel ratios (`w-8 h-[18px]` for small, `w-11 h-6` for middle), smooth knob transition, tactile elevation drop-shadow, no shape distortion, and full accessibility (`role="switch"`, `aria-checked`).

---

## 3. Always Use Custom `<Checkbox>` (Never Native `<input type="checkbox">`)
- **Strict Prohibition**: NEVER render raw native `<input type="checkbox">` elements anywhere in the application.
- **Mandatory Component**: Always import and use the custom `<Checkbox>` component:
  ```jsx
  import { Checkbox } from "Components/UI"; // or relative path
  ```
- **Usage Patterns**:
  - Basic checkbox: `<Checkbox checked={isAgreed} onChange={(e) => setIsAgreed(e.target.checked)}>Accept Terms</Checkbox>`
  - Indeterminate state: `<Checkbox checked={isPartiallySelected} indeterminate={isPartiallySelected} onChange={handleBatchSelect}>Select All</Checkbox>`
  - Sizes: `size="small"`, `size="middle"` (default), or `size="large"`.
  - Group of checkboxes:
    ```jsx
    <Checkbox.Group
      options={[
        { label: "Form 1", value: "f1" },
        { label: "Form 2", value: "f2" },
      ]}
      value={selectedForms}
      onChange={setSelectedForms}
    />
    ```
- **Benefits**: Polished DLF emerald `#1a4d2e` fill, smooth checkmark SVG icon, accessible hidden input for screen readers and keyboard focus, and zero OS-dependent styling quirks.

---

## 4. Strict Theme Accuracy & Visual Cohesion
- **Strict Adherence**: Always respect and preserve the DLF Evaluation Portal design system:
  - **Primary Brand Colors**: Deep Forest Emerald (`#1a4d2e`, `#4A6741`), soft accent emerald (`bg-[#4A6741]/10`, `text-[#4A6741]`).
  - **Surfaces**: Crisp white cards (`bg-white`), warm parchment canvas (`#F5F0E8`, `#FAFBF9`), and subtle glass cards (`bg-white/80 backdrop-blur-xs`).
  - **Precision Borders**: Subtle stone borders (`border-stone-200`, `border-stone-200/90`, `border-stone-300`).
  - **High-Contrast Typography**: Deep charcoal (`#2D2A26`) for headings and body, muted stone (`#5C5852`) for descriptions and metadata, monospace for reference codes.
  - **Tactile Shadows**: Ultra-clean elevation (`shadow-2xs`, `shadow-xs`, `shadow-sm`).

---

## 5. UI/UX Excellence: Always Apply `impeccable` & `ui-ux-pro-max` Skills
- **Layout Architecture**:
  - Always design high-density, ergonomically balanced interfaces.
  - Eliminate large empty white-space voids and scroll fatigue by employing sticky pill-tab navigation systems, segmented view switches, and balanced multi-column grid layouts.
- **Micro-Interactions**:
  - Active states (`active:scale-98`), hover transitions (`transition-all duration-150`), visible focus rings (`focus-visible:ring-2 focus-visible:ring-[#1a4d2e]/25`).
- **Submission Safety**:
  - Always implement universal double-submission protection on all action buttons and forms:
    - Disable the button immediately on the first click.
    - Display an active loading state (`Saving...`, spinner).
    - If submission encounters an error, re-enable the button to allow retrying.
    - If submission succeeds, keep the button disabled to prevent duplicate forms or records.

---

## 6. Absolute Ban on Emojis (Never Use Any Emojis Anywhere)
- **Strict Prohibition**: NEVER use emoji characters anywhere in the entire codebase or application:
  - No emojis in UI components, labels, badges, or buttons.
  - No emojis in toasts, alerts, modal dialogs, or confirmation prompts.
  - No emojis in server logs, console outputs, or database documents.
  - No emojis in assistant responses, code comments, or markdown documents.
- **Mandatory Replacement**: Always use professional, crisp SVG icons from `lucide-react`:
  - Examples: `<Sparkles />`, `<CheckCircle2 />`, `<AlertTriangle />`, `<Download />`, `<FileText />`, `<Eye />`, `<Lock />`, `<Layers />`.

---

> **Verification**: Every code change must be verified against these 6 core laws. Run all unit test suites (`npm test -- --watchAll=false`) and production builds (`npm run build`) before concluding any task.
