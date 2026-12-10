"use client";

import {
  ArrowRight,
  Check,
  Code,
  Copy,
  ExternalLink,
  ListChecks,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings2,
  Sparkles,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Button, type ButtonProps } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Radio, RadioGroup } from "@/components/ui/radio-group";
import {
  Select,
  SelectItem,
  SelectPopup,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { DuiComponentProps } from "@/components/dui/runtime";
import {
  asArray,
  asBool,
  asNumber,
  asRecord,
  asText,
  clampNumber,
  subtleCard,
} from "@/components/dui/helpers";
import type { DuiFormValue } from "@/lib/dui/types";
import { cn } from "@/lib/utils";

const ACTION_ICONS: Record<string, LucideIcon> = {
  arrow: ArrowRight,
  check: Check,
  code: Code,
  copy: Copy,
  external: ExternalLink,
  list: ListChecks,
  play: Play,
  plus: Plus,
  refresh: RefreshCw,
  search: Search,
  settings: Settings2,
  spark: Sparkles,
  zap: Zap,
};

function ActionIcon({ name }: { name?: string }) {
  if (!name) return null;
  const Icon = ACTION_ICONS[name];
  return Icon ? <Icon aria-hidden="true" /> : null;
}

const BUTTON_SIZE: Record<string, NonNullable<ButtonProps["size"]>> = {
  sm: "sm",
  default: "default",
  lg: "lg",
};

const BUTTON_VARIANT: Record<
  string,
  NonNullable<ButtonProps["variant"]>
> = {
  default: "default",
  secondary: "secondary",
  outline: "outline",
  ghost: "ghost",
  link: "link",
  destructive: "destructive",
};

export function ActionButton({ props, node, runtime }: DuiComponentProps) {
  const actionId = asText(props.action, "");
  const action = runtime.actions[actionId];
  const label = asText(props.label, "Continue");
  const icon = <ActionIcon name={asText(props.icon, "")} />;
  const variant = BUTTON_VARIANT[asText(props.variant, "default")] ?? "outline";
  const size = BUTTON_SIZE[asText(props.size, "default")] ?? "default";
  const className = "active:scale-[0.97] transition-[scale,box-shadow,background-color] duration-150";

  if (action?.do === "link") {
    return (
      <Button
        className={className}
        render={<a href={action.href} rel="noreferrer noopener" target="_blank" />}
        size={size}
        variant={variant}
      >
        {icon}
        {label}
        <ExternalLink aria-hidden="true" className="opacity-50" />
      </Button>
    );
  }

  return (
    <Button
      className={cn(className, "w-fit")}
      disabled={runtime.disabled || !action || asBool(props.disabled)}
      onClick={() =>
        runtime.dispatch(
          actionId,
          undefined,
          asRecord(props.payload),
          node.id,
        )
      }
      size={size}
      type="button"
      variant={variant}
    >
      {icon}
      {label}
    </Button>
  );
}

function fieldName(props: Record<string, unknown>, fallback: string) {
  return asText(props.name, fallback) || fallback;
}

function dispatchValues(
  runtime: DuiComponentProps["runtime"],
  actionId: string,
  values: Record<string, DuiFormValue>,
  nodeId: string,
) {
  if (!actionId) return;
  runtime.dispatch(actionId, values, undefined, nodeId);
}

export function InputField({ props, node, runtime }: DuiComponentProps) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const name = fieldName(props, "value");
  const actionId = asText(props.action, "");
  const [value, setValue] = useState(() => asText(props.value, ""));
  const inputType = ["text", "email", "number", "password", "search"].includes(
    asText(props.type, "text"),
  )
    ? asText(props.type, "text")
    : "text";

  const input = (
    <Input
      aria-label={asText(props.label, name)}
      disabled={runtime.disabled || asBool(props.disabled)}
      id={`${id}-${name}`}
      onChange={(event) => setValue(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter" && actionId) {
          event.preventDefault();
          dispatchValues(runtime, actionId, { [name]: value }, node.id);
        }
      }}
      placeholder={asText(props.placeholder, "")}
      type={inputType}
      value={value}
    />
  );

  if (!asText(props.label, "")) return <div className="min-w-0">{input}</div>;
  return (
    <Field className="w-full min-w-0 gap-1.5">
      <FieldLabel htmlFor={`${id}-${name}`}>
        {asText(props.label)}
        {asBool(props.required) ? <span className="text-destructive">*</span> : null}
      </FieldLabel>
      {input}
    </Field>
  );
}

export function TextareaField({ props, node, runtime }: DuiComponentProps) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const name = fieldName(props, "value");
  const actionId = asText(props.action, "");
  const [value, setValue] = useState(() => asText(props.value, ""));
  const textarea = (
    <Textarea
      aria-label={asText(props.label, name)}
      disabled={runtime.disabled || asBool(props.disabled)}
      id={`${id}-${name}`}
      onChange={(event) => setValue(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && actionId) {
          event.preventDefault();
          dispatchValues(runtime, actionId, { [name]: value }, node.id);
        }
      }}
      placeholder={asText(props.placeholder, "")}
      rows={Math.round(clampNumber(props.rows, 2, 12, 3))}
      value={value}
    />
  );
  if (!asText(props.label, "")) return <div className="min-w-0">{textarea}</div>;
  return (
    <Field className="w-full min-w-0 gap-1.5">
      <FieldLabel htmlFor={`${id}-${name}`}>
        {asText(props.label)}
        {asBool(props.required) ? <span className="text-destructive">*</span> : null}
      </FieldLabel>
      {textarea}
    </Field>
  );
}

type Option = { label: string; value: string };

function normalizeOptions(value: unknown): Option[] {
  return asArray(value)
    .slice(0, 30)
    .map((raw, index) => {
      if (typeof raw === "string" || typeof raw === "number") {
        return { label: String(raw), value: String(raw) };
      }
      const record = asRecord(raw);
      const optionValue = asText(record.value ?? record.id ?? record.key, "");
      const optionLabel = asText(record.label ?? record.title ?? record.name, optionValue);
      return optionValue || optionLabel
        ? { label: optionLabel || optionValue, value: optionValue || optionLabel }
        : { label: `Option ${index + 1}`, value: String(index) };
    });
}

export function SelectField({ props, node, runtime }: DuiComponentProps) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const name = fieldName(props, "value");
  const actionId = asText(props.action, "");
  const options = normalizeOptions(props.options);
  const [value, setValue] = useState(() => asText(props.value, options[0]?.value ?? ""));

  const select = (
    <Select
      disabled={runtime.disabled || asBool(props.disabled)}
      items={options}
      onValueChange={(next) => {
        const selected = (next as Option | null)?.value ?? "";
        setValue(selected);
        dispatchValues(runtime, actionId, { [name]: selected }, node.id);
      }}
      value={options.find((option) => option.value === value) ?? null}
    >
      <SelectTrigger
        aria-label={asText(props.label, name)}
        id={`${id}-${name}`}
        size="sm"
      >
        <SelectValue placeholder={asText(props.placeholder, "Choose…")} />
      </SelectTrigger>
      <SelectPopup>
        {options.map((option) => (
          <SelectItem key={option.value} value={option}>
            {option.label}
          </SelectItem>
        ))}
      </SelectPopup>
    </Select>
  );

  if (!asText(props.label, "")) return <div className="min-w-0">{select}</div>;
  return (
    <Field className="w-full min-w-0 gap-1.5">
      <FieldLabel htmlFor={`${id}-${name}`}>{asText(props.label)}</FieldLabel>
      {select}
    </Field>
  );
}

function ToggleRow({
  label,
  children,
}: {
  label: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="flex w-full items-center justify-between gap-3 rounded-lg border border-border/50 bg-background/30 px-3 py-2">
      <span className="min-w-0 text-[12px] text-foreground">{label}</span>
      {children}
    </div>
  );
}

export function CheckboxField({ props, node, runtime }: DuiComponentProps) {
  const name = fieldName(props, "checked");
  const actionId = asText(props.action, "");
  const [checked, setChecked] = useState(() => asBool(props.checked));
  return (
    <ToggleRow label={asText(props.label, "Option")}>
      <Checkbox
        aria-label={asText(props.label, "Option")}
        checked={checked}
        disabled={runtime.disabled || asBool(props.disabled)}
        onCheckedChange={(next) => {
          const value = next === true;
          setChecked(value);
          dispatchValues(runtime, actionId, { [name]: value }, node.id);
        }}
      />
    </ToggleRow>
  );
}

export function SwitchField({ props, node, runtime }: DuiComponentProps) {
  const name = fieldName(props, "enabled");
  const actionId = asText(props.action, "");
  const [checked, setChecked] = useState(() => asBool(props.checked));
  return (
    <ToggleRow label={asText(props.label, "Enabled")}>
      <Switch
        aria-label={asText(props.label, "Enabled")}
        checked={checked}
        disabled={runtime.disabled || asBool(props.disabled)}
        onCheckedChange={(next) => {
          setChecked(next);
          dispatchValues(runtime, actionId, { [name]: next }, node.id);
        }}
      />
    </ToggleRow>
  );
}

export function SliderField({ props, node, runtime }: DuiComponentProps) {
  const name = fieldName(props, "value");
  const actionId = asText(props.action, "");
  const min = asNumber(props.min, 0);
  const max = Math.max(min + 0.01, asNumber(props.max, 100));
  const step = Math.max(0.01, asNumber(props.step, 1));
  const [value, setValue] = useState(() => clampNumber(props.value, min, max, min));
  return (
    <div className="w-full min-w-0">
      <div className="flex items-baseline justify-between gap-2">
        {asText(props.label, "") ? (
          <p className="text-[12px] text-foreground">{asText(props.label)}</p>
        ) : (
          <span />
        )}
        <span className="font-mono text-[10.5px] tabular-nums text-muted-foreground">
          {value}
          {asText(props.unit, "") ? ` ${asText(props.unit)}` : ""}
        </span>
      </div>
      <div className="mt-2">
        <Slider
          disabled={runtime.disabled}
          getAriaLabel={() => asText(props.label, "Value")}
          max={max}
          min={min}
          onValueChange={(next) => {
            const numeric = Array.isArray(next) ? Number(next[0]) : Number(next);
            if (Number.isFinite(numeric)) setValue(clampNumber(numeric, min, max, min));
          }}
          onValueCommitted={(next) => {
            const numeric = Array.isArray(next) ? Number(next[0]) : Number(next);
            if (Number.isFinite(numeric)) {
              dispatchValues(
                runtime,
                actionId,
                { [name]: clampNumber(numeric, min, max, min) },
                node.id,
              );
            }
          }}
          step={step}
          value={value}
        />
      </div>
    </div>
  );
}

export function DateField({ props, node, runtime }: DuiComponentProps) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const name = fieldName(props, "date");
  const actionId = asText(props.action, "");
  const [value, setValue] = useState(() => asText(props.value, ""));
  const input = (
    <Input
      aria-label={asText(props.label, name)}
      disabled={runtime.disabled || asBool(props.disabled)}
      id={`${id}-${name}`}
      max={asText(props.max, "") || undefined}
      min={asText(props.min, "") || undefined}
      onChange={(event) => {
        setValue(event.target.value);
        dispatchValues(runtime, actionId, { [name]: event.target.value }, node.id);
      }}
      type="date"
      value={value}
    />
  );
  if (!asText(props.label, "")) return <div className="min-w-0">{input}</div>;
  return (
    <Field className="w-full min-w-0 gap-1.5">
      <FieldLabel htmlFor={`${id}-${name}`}>{asText(props.label)}</FieldLabel>
      {input}
    </Field>
  );
}

export function RadioField({ props, node, runtime }: DuiComponentProps) {
  const name = fieldName(props, "choice");
  const actionId = asText(props.action, "");
  const options = normalizeOptions(props.options);
  const [value, setValue] = useState(() => asText(props.value, options[0]?.value ?? ""));
  return (
    <Field className="w-full min-w-0 gap-1.5">
      {asText(props.label, "") ? <FieldLabel>{asText(props.label)}</FieldLabel> : null}
      <RadioGroup
        className="gap-2"
        disabled={runtime.disabled || asBool(props.disabled)}
        onValueChange={(next) => {
          const selected = String(next ?? "");
          setValue(selected);
          dispatchValues(runtime, actionId, { [name]: selected }, node.id);
        }}
        value={value}
      >
        {options.map((option) => (
          <label
            className="flex cursor-pointer items-center gap-2 text-[12px] text-foreground"
            key={option.value}
          >
            <Radio value={option.value} />
            {option.label}
          </label>
        ))}
      </RadioGroup>
    </Field>
  );
}

/* --------------------------------- form ---------------------------------- */

type FormField = {
  name: string;
  label: string;
  type: string;
  placeholder?: string;
  options: Option[];
  required: boolean;
  value: DuiFormValue;
  rows?: number;
  min?: number;
  max?: number;
  step?: number;
};

function normalizeFormFields(value: unknown): FormField[] {
  return asArray(value)
    .slice(0, 12)
    .map((raw, index) => {
      const record = asRecord(raw);
      const name = asText(record.name ?? record.key, `field_${index + 1}`)
        .toLowerCase()
        .replace(/[^a-z0-9_]+/g, "_");
      const options = normalizeOptions(record.options);
      const type = asText(record.type, "text");
      const rawValue = record.value ?? record.checked ?? record.default;
      let initial: DuiFormValue;
      if (type === "toggle" || type === "switch" || type === "checkbox") {
        initial =
          rawValue === true ||
          rawValue === "true" ||
          rawValue === 1 ||
          rawValue === "1";
      } else if (type === "slider") {
        initial = asNumber(rawValue, asNumber(record.min, 0));
      } else if (type === "select" || type === "radio") {
        initial =
          typeof rawValue === "string" || typeof rawValue === "number"
            ? rawValue
            : options[0]?.value ?? "";
      } else {
        initial =
          typeof rawValue === "string" ||
          typeof rawValue === "number" ||
          typeof rawValue === "boolean"
            ? rawValue
            : "";
      }
      return {
        name,
        label: asText(record.label ?? record.title, name.replaceAll("_", " ")),
        type,
        placeholder: asText(record.placeholder, ""),
        options,
        required: record.required === true,
        value: initial,
        rows: record.rows ? Math.round(asNumber(record.rows, 3)) : undefined,
        min: record.min !== undefined ? asNumber(record.min, 0) : undefined,
        max: record.max !== undefined ? asNumber(record.max, 100) : undefined,
        step: record.step !== undefined ? asNumber(record.step, 1) : undefined,
      };
    })
    .filter((field) => field.name);
}

export function Form({ props, children, node, runtime }: DuiComponentProps) {
  const prefix = useId().replace(/[^a-zA-Z0-9]/g, "");
  const fields = normalizeFormFields(props.fields);
  const submitId = asText(props.submit, "");
  const [values, setValues] = useState<Record<string, DuiFormValue>>(() =>
    Object.fromEntries(fields.map((field) => [field.name, field.value])),
  );
  const [submitted, setSubmitted] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const columns = Math.round(clampNumber(props.columns, 1, 2, 2));
  const valid = fields.every((field) => {
    if (!field.required) return true;
    const value = values[field.name];
    if (typeof value === "boolean") return value;
    if (typeof value === "number") return Number.isFinite(value);
    return Boolean(String(value ?? "").trim());
  });

  function setField(name: string, value: DuiFormValue) {
    setSubmitted(false);
    setValues((current) => ({ ...current, [name]: value }));
  }

  const fieldNodes = fields.map((field) => {
    const id = `${prefix}-${field.name}`;
    const value = values[field.name];
    if (field.type === "textarea") {
      return (
        <Field className="gap-1.5 sm:col-span-2" key={field.name}>
          <FieldLabel htmlFor={id}>
            {field.label}
            {field.required ? <span className="text-destructive">*</span> : null}
          </FieldLabel>
          <Textarea
            disabled={runtime.disabled}
            id={id}
            onChange={(event) => setField(field.name, event.target.value)}
            placeholder={field.placeholder}
            rows={field.rows ?? 3}
            value={String(value ?? "")}
          />
        </Field>
      );
    }
    if (field.type === "select") {
      return (
        <Field className="gap-1.5" key={field.name}>
          <FieldLabel htmlFor={id}>{field.label}</FieldLabel>
          <Select
            disabled={runtime.disabled}
            items={field.options}
            onValueChange={(next) =>
              setField(field.name, (next as Option | null)?.value ?? "")
            }
            value={field.options.find((option) => option.value === value) ?? null}
          >
            <SelectTrigger id={id} size="sm">
              <SelectValue placeholder={field.placeholder || "Choose…"} />
            </SelectTrigger>
            <SelectPopup>
              {field.options.map((option) => (
                <SelectItem key={option.value} value={option}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectPopup>
          </Select>
        </Field>
      );
    }
    if (field.type === "toggle" || field.type === "switch") {
      return (
        <div className="sm:col-span-2" key={field.name}>
          <ToggleRow label={field.label}>
            <Switch
              aria-label={field.label}
              checked={Boolean(value)}
              disabled={runtime.disabled}
              onCheckedChange={(next) => setField(field.name, next)}
            />
          </ToggleRow>
        </div>
      );
    }
    if (field.type === "checkbox") {
      return (
        <div className="sm:col-span-2" key={field.name}>
          <ToggleRow label={field.label}>
            <Checkbox
              aria-label={field.label}
              checked={Boolean(value)}
              disabled={runtime.disabled}
              onCheckedChange={(next) => setField(field.name, next === true)}
            />
          </ToggleRow>
        </div>
      );
    }
    if (field.type === "radio") {
      return (
        <Field className="gap-1.5 sm:col-span-2" key={field.name}>
          <FieldLabel>{field.label}</FieldLabel>
          <RadioGroup
            className="gap-2"
            disabled={runtime.disabled}
            onValueChange={(next) => setField(field.name, String(next ?? ""))}
            value={String(value ?? "")}
          >
            {field.options.map((option) => (
              <label
                className="flex cursor-pointer items-center gap-2 text-[12px] text-foreground"
                key={option.value}
              >
                <Radio value={option.value} />
                {option.label}
              </label>
            ))}
          </RadioGroup>
        </Field>
      );
    }
    if (field.type === "slider") {
      const min = field.min ?? 0;
      const max = Math.max(min + 0.01, field.max ?? 100);
      return (
        <div className="sm:col-span-2" key={field.name}>
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[12px] text-foreground">{field.label}</span>
            <span className="font-mono text-[10.5px] tabular-nums text-muted-foreground">
              {String(value ?? min)}
            </span>
          </div>
          <div className="mt-2">
            <Slider
              disabled={runtime.disabled}
              getAriaLabel={() => field.label}
              max={max}
              min={min}
              onValueChange={(next) => {
                const numeric = Array.isArray(next) ? Number(next[0]) : Number(next);
                if (Number.isFinite(numeric)) setField(field.name, numeric);
              }}
              step={field.step ?? 1}
              value={Number(value ?? min)}
            />
          </div>
        </div>
      );
    }
    const inputType =
      field.type === "date"
        ? "date"
        : field.type === "number"
          ? "number"
          : field.type === "email"
            ? "email"
            : field.type === "password"
              ? "password"
              : "text";
    return (
      <Field
        className={cn("gap-1.5", inputType === "date" && "sm:col-span-2")}
        key={field.name}
      >
        <FieldLabel htmlFor={id}>
          {field.label}
          {field.required ? <span className="text-destructive">*</span> : null}
        </FieldLabel>
        <Input
          disabled={runtime.disabled}
          id={id}
          onChange={(event) => setField(field.name, event.target.value)}
          placeholder={field.placeholder}
          type={inputType}
          value={String(value ?? "")}
        />
      </Field>
    );
  });

  return (
    <form
      className={cn(subtleCard(), "min-w-0 px-3.5 py-3")}
      onSubmit={(event) => {
        event.preventDefault();
        setAttempted(true);
        if (!valid || !submitId) return;
        runtime.dispatch(submitId, values, undefined, node.id);
        setSubmitted(true);
      }}
    >
      {asText(props.title, "") || asText(props.description, "") ? (
        <div className="mb-3">
          {asText(props.title, "") ? (
            <p className="text-[12.5px] font-semibold text-foreground">
              {asText(props.title)}
            </p>
          ) : null}
          {asText(props.description, "") ? (
            <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
              {asText(props.description)}
            </p>
          ) : null}
        </div>
      ) : null}
      {children.length ? <div className="mb-3 flex flex-col gap-2">{children}</div> : null}
      <div
        className={cn(
          "grid gap-3",
          columns === 2 ? "grid-cols-1 sm:grid-cols-2" : "grid-cols-1",
        )}
      >
        {fieldNodes}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          className="active:scale-[0.97] transition-[scale,box-shadow] duration-150"
          disabled={runtime.disabled || !submitId}
          size="sm"
          type="submit"
        >
          {runtime.actions[submitId]?.label ?? asText(props.submitLabel, "Submit")}
        </Button>
        {submitted ? (
          <p className="text-[10.5px] text-info-foreground">
            {asText(props.success, "Sent.")}
          </p>
        ) : attempted && !valid ? (
          <p className="text-[10.5px] text-destructive-foreground">
            Fill the required fields.
          </p>
        ) : null}
      </div>
    </form>
  );
}


