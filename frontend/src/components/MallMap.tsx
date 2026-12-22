import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import type { StoreSummary } from "../api/client";
import { FLOORS, OUTLINE, PLAN, floorName, type Rect } from "../utils/mall";
import { STORE_STATE } from "../utils/status";
import { Icon } from "./icons";

const place = (r: Rect): CSSProperties => ({
  left: `${((r.x1 - PLAN.x) / PLAN.width) * 100}%`,
  top: `${((r.z1 - PLAN.z) / PLAN.depth) * 100}%`,
  width: `${((r.x2 - r.x1) / PLAN.width) * 100}%`,
  height: `${((r.z2 - r.z1) / PLAN.depth) * 100}%`,
});

/** One floor seen from above. Live stores have their lights on; vacant ones are only an outline. */
export function MallMap({ floor, stores }: { floor: number; stores: StoreSummary[] }) {
  const plan = FLOORS[floor];
  if (!plan) return null;
  const { stairs } = plan;
  const steps = Array.from({ length: 6 }, (_, i) => stairs.z1 + ((stairs.z2 - stairs.z1) * (i + 0.5)) / 6);

  return (
    <div className="plan">
      <svg viewBox={`${PLAN.x} ${PLAN.z} ${PLAN.width} ${PLAN.depth}`} aria-hidden>
        <path className="plan__walls" d={OUTLINE} />
        {plan.openings.map((d) => <path key={d} className="plan__opening" d={d} />)}
        <rect className="plan__stairs" x={stairs.x1} y={stairs.z1} width={stairs.x2 - stairs.x1} height={stairs.z2 - stairs.z1} />
        {steps.map((z) => <line key={z} className="plan__stairs" x1={stairs.x1} x2={stairs.x2} y1={z} y2={z} />)}
      </svg>
      {plan.landmarks.map(({ label, icon, bare, ...rect }) => (
        <div key={label} className={`unit unit--landmark${bare ? " unit--bare" : ""}${rect.x2 - rect.x1 < 45 ? " unit--small" : ""}`} style={place(rect)}><Icon name={icon} size={20} /><span className="unit__name">{label}</span></div>
      ))}
      {stores.map((store, i) => {
        const rect = plan.units[store.code];
        if (!rect) return null;
        const lit = store.liveLabel !== null && store.status === "OPEN";
        const { label, icon } = STORE_STATE[store.state];
        const className = ["unit", lit && "unit--lit", store.status === "VACANT" && "unit--vacant", store.isOwner && "unit--mine"];
        return (
          <Link
            key={store.code}
            to={`/stores/${store.code}`}
            className={className.filter(Boolean).join(" ")}
            style={{ ...place(rect), "--delay": `${i * 90}ms` } as CSSProperties}
            aria-label={`${store.code}, ${store.shopName ?? "no shop name"}, ${label.toLowerCase()}${store.isOwner ? ", your store" : ""}`}
          >
            <span className="unit__code">{store.code}</span>
            <span className="unit__name">{store.shopName}</span>
            {store.state !== "live" && <span className="unit__state"><Icon name={icon} size={16} /><span>{label}</span></span>}
          </Link>
        );
      })}
    </div>
  );
}

export function FloorPicker({ floor, onChange }: { floor: number; onChange: (floor: number) => void }) {
  return (
    <div className="floors" role="group" aria-label="Floor">
      {Object.keys(FLOORS).map(Number).map((n) => (
        <button key={n} type="button" aria-pressed={n === floor} className={n === floor ? "lettering" : undefined} onClick={() => onChange(n)}>
          {floorName(n)}
        </button>
      ))}
    </div>
  );
}
