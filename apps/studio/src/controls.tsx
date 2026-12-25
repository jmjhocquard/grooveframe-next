/** The controls that all settings are made of. Range, default and explanation come from the format itself. */
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { ACCEPT } from './document/images.js';
import { ruleOf, valueAt } from './document/paths.js';
import { isChanged, startValue } from './document/start.js';
import { editValue, finish, importAddress, importImage, say, useConfig, useStudio } from './store.js';

interface Common {
  readonly path: string;
  readonly label: string;
}

/** The mark of a value that was changed since the project started. Pressing it brings back what was there. */
function Reset({ path, label }: Common) {
  const config = useConfig();
  const start = useStudio((state) => state.start);
  if (!isChanged(config, start, path)) return <span className="mark" />;
  return (
    <button
      type="button"
      className="mark changed"
      title={`Reset ${label.toLowerCase()}`}
      aria-label={`Reset ${label.toLowerCase()}`}
      onClick={(event) => {
        editValue(path, startValue(config, start, path));
        // The mark goes away; what it belongs to stays.
        const row = event.currentTarget.closest('.row, fieldset');
        const chosen = row?.querySelector<HTMLElement>('input:checked');
        (chosen ?? row?.querySelector<HTMLElement>('input, textarea'))?.focus();
      }}
    >
      <svg viewBox="0 0 16 16" aria-hidden="true">
        <path d="M3 8a5 5 0 1 0 1.8-3.8M3 2v3.2h3.2" />
      </svg>
    </button>
  );
}

/** A number as text that follows the value until it is being typed in. */
export function NumberField(props: {
  readonly value: number;
  readonly digits: number;
  readonly label: string;
  readonly id?: string;
  readonly step: number;
  readonly least: number;
  readonly most: number;
  /** Said when something else was typed. */
  readonly range: string;
  /** Stands in for the number while the value is worked out. Typing it, or nothing, goes back to that. */
  readonly auto?: { readonly word: string; readonly on: boolean; readonly value: number } | undefined;
  readonly onChange: (value: number) => void;
}) {
  const { value, digits, label, id, step, least, most, range, auto, onChange } = props;
  const [typed, setTyped] = useState<string>();
  const shown = auto?.on ? auto.word : String(Number(value.toFixed(digits)));
  const commit = (text: string) => {
    if (auto && ['', auto.word.toLowerCase()].includes(text.trim().toLowerCase())) {
      onChange(auto.value);
      setTyped(undefined);
      return finish();
    }
    const wanted = Number(text.replace(',', '.').replace('−', '-'));
    const given = text.trim() !== '' && Number.isFinite(wanted);
    if (given) onChange(wanted);
    // Half a step of rounding is no mistake.
    if (!given || wanted < least - step / 2 || wanted > most + step / 2) say(range);
    setTyped(undefined);
    finish();
  };
  return (
    <input
      {...(id && { id })}
      className="number"
      inputMode="decimal"
      autoComplete="off"
      aria-label={label}
      value={typed ?? shown}
      onChange={(event) => setTyped(event.target.value)}
      onFocus={(event) => event.target.select()}
      onBlur={() => typed !== undefined && commit(typed)}
      onKeyDown={(event) => {
        // What nobody has typed is no value: the field may show one that follows something else.
        if (event.key === 'Enter') typed === undefined ? finish() : commit(typed);
        else if (event.key === 'Escape') setTyped(undefined);
        else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          event.preventDefault();
          setTyped(undefined);
          onChange(value + (event.key === 'ArrowUp' ? 1 : -1) * step * (event.shiftKey ? 10 : 1));
        }
      }}
    />
  );
}

interface ScaleProps extends Common {
  /** What is shown is the stored value times this. */
  readonly factor?: number;
  readonly unit?: string;
  /** Steps of what is shown. */
  readonly step?: number;
  /** A narrower range than the format allows, for the scale only. Typing reaches the rest. */
  readonly from?: number;
  readonly to?: number;
  /** Equal distances mean equal ratios. */
  readonly ratio?: boolean;
  /** Shown while the value itself is empty, for values that follow something else. */
  readonly fallback?: number;
  /** Shown instead of the number at the default. */
  readonly auto?: string;
}

export function Scale(props: ScaleProps) {
  const { path, label, factor = 1, unit = '', step = 1, ratio = false, fallback, auto } = props;
  const id = useId();
  const rule = ruleOf(path);
  const stored = valueAt(useConfig(), path) as number | null;
  const value = (stored ?? fallback ?? 0) * factor;
  const [least, most] = [(rule.minimum ?? 0) * factor, (rule.maximum ?? 1) * factor];
  const [low, high] = [props.from ?? least, props.to ?? most];
  // A step of a ratio is smaller than a whole unit at the low end, and must not be rounded away.
  const digits = Math.max(ratio ? 1 : 0, -Math.floor(Math.log10(step) + 1e-9));
  const store = (next: number, gesture?: string) => {
    const kept = Math.min(Math.max(next, least), most);
    editValue(path, Number((Number(kept.toFixed(digits)) / factor).toFixed(6)), gesture);
  };
  // The scale works in hundredths of its length when it counts ratios.
  const toScale = (v: number) => (ratio ? Math.log(v / low) / Math.log(high / low) : v);
  const fromScale = (s: number) => (ratio ? low * (high / low) ** s : s);
  const at = Math.min(Math.max(value, low), high);
  const shareOf = (v: number) => (ratio ? toScale(v) : (v - low) / (high - low));
  const share = shareOf(at);
  // Where a value can go both ways, the bar grows from the place that changes nothing.
  const still = ratio ? Number(rule.default ?? 0) * factor : 0;
  const zero = still > low && still < high ? shareOf(still) : 0;
  const automatic = auto !== undefined && stored === rule.default;
  return (
    <div className="row scale" title={rule.description}>
      <Reset path={path} label={label} />
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type="range"
        min={ratio ? 0 : low}
        max={ratio ? 1 : high}
        step={ratio ? 0.005 : step}
        value={ratio ? toScale(at) : at}
        style={{ '--at': share, '--zero': zero } as React.CSSProperties}
        aria-valuetext={automatic ? auto : `${Number(value.toFixed(digits))} ${unit}`.trim()}
        onChange={(event) => store(fromScale(Number(event.target.value)), path)}
        onPointerUp={finish}
        onBlur={finish}
      />
      <span className="value">
        <NumberField
          value={value}
          digits={digits}
          step={step}
          least={least}
          most={most}
          range={`${label} is a number from ${Number(least.toFixed(digits))} to ${Number(most.toFixed(digits))} ${unit}`
            .trim()
            .concat('.')}
          label={`${label}, ${unit || 'number'}`}
          auto={
            auto === undefined
              ? undefined
              : { word: auto, on: automatic, value: Number(rule.default) * factor }
          }
          onChange={(next) => store(next, path)}
        />
        <span className="unit" aria-hidden="true">
          {automatic ? '' : unit}
        </span>
      </span>
    </div>
  );
}

interface SwitchProps {
  readonly id: string;
  readonly on: boolean;
  readonly disabled?: boolean;
  readonly onChange: (on: boolean) => void;
}

export function Switch({ id, on, disabled, onChange }: SwitchProps) {
  return (
    <input
      id={id}
      type="checkbox"
      // biome-ignore lint/a11y/useAriaPropsForRole: a checkbox says itself whether it is checked, and aria-checked is forbidden on it
      role="switch"
      checked={on}
      disabled={disabled}
      onChange={(event) => onChange(event.target.checked)}
    />
  );
}

export function Toggle({ path, label }: Common) {
  const id = useId();
  const on = valueAt(useConfig(), path) as boolean;
  return (
    <div className="row" title={ruleOf(path).description}>
      <Reset path={path} label={label} />
      <label htmlFor={id}>{label}</label>
      <Switch id={id} on={on} onChange={(value) => editValue(path, value)} />
    </div>
  );
}

const words = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1).replaceAll('-', ' ')}`;

interface ChoiceProps extends Common {
  readonly names?: Readonly<Record<string, string>>;
  /** A picture for each option. */
  readonly picture?: (option: string) => ReactNode;
  readonly columns?: number;
  readonly onPick?: (option: string | number) => void;
  /** Why an option would show nothing here. The one in use can always be seen. */
  readonly without?: (option: string | number) => string | undefined;
  /** It begins a group whose title would only say the same: the label takes the title's place. */
  readonly heading?: boolean;
}

/** One of a few. Radio buttons underneath, so that arrow keys work as everywhere. */
export function Choice({ path, label, names = {}, picture, columns, onPick, without, heading }: ChoiceProps) {
  const id = useId();
  const rule = ruleOf(path);
  const value = valueAt(useConfig(), path);
  const options = rule.enum ?? [];
  return (
    <fieldset
      className={['choice', picture && 'pictures', heading && 'first'].filter(Boolean).join(' ')}
      title={rule.description}
      aria-labelledby={`${id}-name`}
    >
      <legend>
        <Reset path={path} label={label} />
        <span id={`${id}-name`}>{label}</span>
      </legend>
      <div style={{ '--columns': columns ?? Math.min(options.length, 4) } as React.CSSProperties}>
        {options.map((option) => {
          const reason = option === value ? undefined : without?.(option);
          return (
            <label key={option}>
              <input
                type="radio"
                name={id}
                value={option}
                checked={option === value}
                disabled={Boolean(reason)}
                onChange={() => (onPick ? onPick(option) : editValue(path, option))}
              />
              <span>
                {picture?.(String(option))}
                {names[option] ?? words(String(option))}
                {reason && <small>{reason}</small>}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

const HEX = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;
const long = (hex: string) =>
  hex.length === 4 ? `#${[...hex.slice(1)].map((c) => c + c).join('')}` : hex.toLowerCase();

/** A colour by eye or by number. `fill` shows a share of the well filled, for pigment. */
export function Colour({
  path,
  label,
  fill = 1,
  children,
}: Common & { fill?: number; children?: ReactNode }) {
  const id = useId();
  const value = valueAt(useConfig(), path) as string;
  const [typed, setTyped] = useState<string>();
  const well = useRef<HTMLInputElement>(null);
  // React's onChange fires while the picker moves; the browser's own `change` tells when it is closed.
  useEffect(() => {
    const input = well.current;
    input?.addEventListener('change', finish);
    return () => input?.removeEventListener('change', finish);
  }, []);
  const commit = (text: string) => {
    const [, digits] = HEX.exec(text.trim()) ?? [];
    if (digits) editValue(path, long(`#${digits}`));
    else say(`${label} is a colour such as #d9b45b.`);
    setTyped(undefined);
  };
  return (
    <div className="row colour" title={ruleOf(path).description}>
      <Reset path={path} label={label} />
      <label htmlFor={id}>{label}</label>
      <span className="well" style={{ '--dye': value, '--fill': fill } as React.CSSProperties}>
        <input
          ref={well}
          type="color"
          aria-label={`${label}, pick`}
          value={long(value)}
          onChange={(event) => editValue(path, event.target.value, path)}
        />
      </span>
      <input
        id={id}
        className="hex"
        spellCheck={false}
        autoComplete="off"
        maxLength={7}
        value={typed ?? value}
        onChange={(event) => setTyped(event.target.value)}
        onFocus={(event) => event.target.select()}
        onBlur={() => typed !== undefined && commit(typed)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') commit(typed ?? value);
          if (event.key === 'Escape') setTyped(undefined);
        }}
      />
      {children}
    </div>
  );
}

export function Words({ path, label, lines = 1 }: Common & { lines?: number }) {
  const id = useId();
  const value = valueAt(useConfig(), path) as string;
  const { maxLength, description } = ruleOf(path);
  const shared = {
    id,
    value,
    maxLength,
    onChange: (event: { target: { value: string } }) => editValue(path, event.target.value, path),
    onBlur: finish,
  };
  return (
    <div className="row words" title={description}>
      <Reset path={path} label={label} />
      <label htmlFor={id}>{label}</label>
      {lines > 1 ? <textarea rows={lines} {...shared} /> : <input {...shared} />}
    </div>
  );
}

/** Takes an image by dialog, by dropping it, or by pasting while it has the focus. */
export function ImageField({
  path,
  label,
  address,
  onClear,
}: Common & { address: string | undefined; onClear: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [asking, setAsking] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (asking) field.current?.focus();
  }, [asking]);
  const stored = valueAt(useConfig(), `${path}${/artwork\.\w+$/.test(path) ? '.src' : ''}`);
  const remote = typeof stored === 'string' && /^https?:/i.test(stored) ? stored : '';
  const take = (files: FileList | null | undefined) => {
    const file = [...(files ?? [])].find(
      (each) => each.type.startsWith('image/') || /\.svg$/i.test(each.name),
    );
    if (file) void importImage(file, path);
  };
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: dropping is an extra; the button inside does the same
    <div
      className={over ? 'image over' : 'image'}
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        event.stopPropagation();
        setOver(false);
        take(event.dataTransfer.files);
      }}
      onPaste={(event) => take(event.clipboardData.files)}
    >
      {address && <img src={address} alt="" />}
      <input
        ref={input}
        type="file"
        accept={ACCEPT}
        hidden
        onChange={(event) => {
          take(event.target.files);
          event.target.value = '';
        }}
      />
      <button type="button" className="take" onClick={() => input.current?.click()}>
        {address ? `Replace ${label.toLowerCase()}` : `Choose ${label.toLowerCase()}`}
      </button>
      {address ? (
        <button type="button" aria-label={`Remove ${label.toLowerCase()}`} onClick={onClear}>
          Remove
        </button>
      ) : null}
      {asking || remote ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const typed = new FormData(event.currentTarget).get('address');
            if (importAddress(String(typed), path)) setAsking(false);
          }}
        >
          {/* The key brings the new address in after another image was chosen. */}
          <input
            ref={field}
            key={remote}
            name="address"
            type="text"
            inputMode="url"
            spellCheck={false}
            autoComplete="off"
            aria-label={`Address of the ${label.toLowerCase()}`}
            placeholder="https://"
            defaultValue={remote}
          />
          <button type="submit">Use</button>
        </form>
      ) : (
        <button
          type="button"
          className="plain"
          aria-label={`Use a web address for the ${label.toLowerCase()}`}
          onClick={() => setAsking(true)}
        >
          Use a web address
        </button>
      )}
      {!address && <span className="hint">or drop a file here</span>}
    </div>
  );
}

/** `quiet` keeps the title for screen readers where the button above says the same. */
export function Group({
  title,
  quiet = false,
  children,
}: {
  title: string;
  quiet?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset would hold others, and its legend cannot be a heading everywhere
    <div className="group" role="group" aria-labelledby={id}>
      <h3 id={id} className={quiet ? 'hidden' : undefined}>
        {title}
      </h3>
      {children}
    </div>
  );
}
