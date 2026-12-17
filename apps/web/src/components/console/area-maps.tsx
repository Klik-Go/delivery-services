"use client";

import "leaflet/dist/leaflet.css";
import type { AreaOutline } from "@klikgo/core";
import type { LayerGroup, Map as LeafletMap } from "leaflet";
import { useTranslations } from "next-intl";
import { useEffect, useRef, type JSX } from "react";
import { Button } from "@klikgo/ui";
import type { Wire } from "@/components/admin/wire";
import { mapTileUrl } from "@/lib/map-tiles";

const TILES = mapTileUrl(process.env.NEXT_PUBLIC_MAP_TILE_URL);
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
/** Makati: where the map opens before any area is drawn. */
const START: [number, number] = [14.5547, 121.0244];

/** SVG classes per status (tokens, so both themes follow). Paused areas are dashed. */
const OUTLINE_CLASS: Record<AreaOutline["status"], string> = {
  live: "fill-certified stroke-certified",
  paused: "fill-awaiting stroke-awaiting",
  coming_soon: "fill-aura stroke-aura",
};

export type Corner = [number, number];

/** Every area the person may see, coloured by status; clicking an outline opens its record. */
export function CoverageMap({
  outlines,
  onOpen,
}: {
  readonly outlines: readonly Wire<AreaOutline>[];
  readonly onOpen: (id: string) => void;
}): JSX.Element {
  const t = useTranslations("ConsoleAreas");
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const layer = useRef<LayerGroup | null>(null);
  const open = useRef(onOpen);
  useEffect(() => {
    open.current = onOpen;
  }, [onOpen]);

  useEffect(() => {
    let cancelled = false;
    void import("leaflet").then((L) => {
      if (cancelled || !container.current) return;
      if (!map.current) {
        map.current = L.map(container.current, { scrollWheelZoom: false }).setView(START, 9);
        L.tileLayer(TILES, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(map.current);
        layer.current = L.layerGroup().addTo(map.current);
      }
      const group = layer.current;
      if (!group) return;
      group.clearLayers();
      const bounds = L.latLngBounds([]);
      for (const outline of outlines) {
        if (outline.ring.length < 3) continue;
        const corners = outline.ring.map(([lng = 0, lat = 0]) => L.latLng(lat, lng));
        corners.forEach((corner) => bounds.extend(corner));
        L.polygon(corners, {
          className: OUTLINE_CLASS[outline.status],
          weight: 2,
          fillOpacity: 0.2,
          ...(outline.status === "live" ? {} : { dashArray: "6 4" }),
        })
          .bindTooltip(`${outline.name} · ${t(`status.${outline.status}`)}`)
          .on("click", () => open.current(outline.id))
          .addTo(group);
      }
      if (bounds.isValid()) map.current?.fitBounds(bounds, { padding: [24, 24] });
    });
    return () => {
      cancelled = true;
    };
  }, [outlines, t]);

  useEffect(
    () => () => {
      map.current?.remove();
      map.current = null;
    },
    [],
  );

  return (
    <div
      ref={container}
      role="img"
      aria-label={t("mapLabel", { count: outlines.length })}
      className="isolate h-64 w-full lg:h-80"
    />
  );
}

/**
 * Draw a new area's outline: click to add a corner, drag a corner to move it. Corners are
 * [lng, lat] like GeoJSON; the server rejects outlines whose edges cross.
 */
export function OutlineInput({
  ring,
  onChange,
  describedBy,
}: {
  readonly ring: readonly Corner[];
  readonly onChange: (ring: Corner[]) => void;
  readonly describedBy: string;
}): JSX.Element {
  const t = useTranslations("ConsoleAreas");
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const layer = useRef<LayerGroup | null>(null);
  const latest = useRef({ ring, onChange });
  useEffect(() => {
    latest.current = { ring, onChange };
  }, [ring, onChange]);

  useEffect(() => {
    let cancelled = false;
    void import("leaflet").then((L) => {
      if (cancelled || !container.current || map.current) return;
      const instance = L.map(container.current).setView(START, 12);
      L.tileLayer(TILES, { maxZoom: 19, attribution: ATTRIBUTION }).addTo(instance);
      layer.current = L.layerGroup().addTo(instance);
      instance.on("click", (event) => {
        const { ring: current, onChange: change } = latest.current;
        change([
          ...current,
          [Number(event.latlng.lng.toFixed(6)), Number(event.latlng.lat.toFixed(6))],
        ]);
      });
      map.current = instance;
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    void import("leaflet").then((L) => {
      const group = layer.current;
      if (!group) return;
      group.clearLayers();
      if (ring.length >= 2) {
        L.polygon(
          ring.map(([lng, lat]) => [lat, lng]),
          { className: "fill-aura stroke-aura", weight: 2, fillOpacity: 0.2 },
        ).addTo(group);
      }
      ring.forEach(([lng, lat], index) => {
        const marker = L.marker([lat, lng], {
          draggable: true,
          keyboard: true,
          title: t("corner", { number: index + 1 }),
          icon: L.divIcon({
            className: "bg-action rounded-full border-2 border-white",
            iconSize: [14, 14],
          }),
        }).addTo(group);
        marker.on("dragend", () => {
          const position = marker.getLatLng();
          const { ring: current, onChange: change } = latest.current;
          change(
            current.map((corner, i) =>
              i === index
                ? [Number(position.lng.toFixed(6)), Number(position.lat.toFixed(6))]
                : corner,
            ),
          );
        });
      });
    });
  }, [ring, t]);

  useEffect(
    () => () => {
      map.current?.remove();
      map.current = null;
    },
    [],
  );

  return (
    <div className="flex flex-col gap-2">
      <div
        ref={container}
        aria-describedby={describedBy}
        className="rounded-control border-rule-strong isolate h-64 w-full overflow-hidden border"
      />
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-label text-ink-muted mr-auto">
          {t("corners", { count: ring.length })}
        </span>
        <Button
          type="button"
          variant="secondary"
          className="lg:h-control lg:min-h-control"
          disabled={ring.length === 0}
          onClick={() => onChange(ring.slice(0, -1))}
        >
          {t("undoCorner")}
        </Button>
        <Button
          type="button"
          variant="secondary"
          className="lg:h-control lg:min-h-control"
          disabled={ring.length === 0}
          onClick={() => onChange([])}
        >
          {t("clearOutline")}
        </Button>
      </div>
    </div>
  );
}
