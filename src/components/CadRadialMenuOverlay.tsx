"use client";

import React from "react";
import {
  buildSectorArcPath,
  computeClampedRadialLabelPositions,
  RADIAL_MENU_CANCEL_RADIUS_PX,
  RADIAL_MENU_ITEMS,
  RADIAL_MENU_RING_RADIUS_PX,
  resolveRadialMenuSelection,
} from "@/lib/cad/radial-menu";

interface CadRadialMenuOverlayProps {
  open: boolean;
  origin: { x: number; y: number };
  cursor: { x: number; y: number };
  containerWidth: number;
  containerHeight: number;
  darkCanvas: boolean;
}

export function CadRadialMenuOverlay({
  open,
  origin,
  cursor,
  containerWidth,
  containerHeight,
  darkCanvas,
}: CadRadialMenuOverlayProps) {
  if (!open) return null;

  const dx = cursor.x - origin.x;
  const dy = cursor.y - origin.y;
  const selection = resolveRadialMenuSelection(
    dx,
    dy,
    RADIAL_MENU_CANCEL_RADIUS_PX
  );
  const labelPositions = computeClampedRadialLabelPositions(
    origin.x,
    origin.y,
    containerWidth > 0 ? containerWidth : 800,
    containerHeight > 0 ? containerHeight : 600
  );

  const ringStroke = darkCanvas
    ? "rgba(148, 163, 184, 0.42)"
    : "rgba(51, 65, 85, 0.35)";
  const dividerStroke = darkCanvas
    ? "rgba(148, 163, 184, 0.3)"
    : "rgba(71, 85, 105, 0.25)";
  const ringFill = darkCanvas
    ? "rgba(15, 23, 42, 0.38)"
    : "rgba(255, 255, 255, 0.55)";

  const cancelCenterX = Math.max(
    48,
    Math.min(Math.max(48, (containerWidth > 0 ? containerWidth : 800) - 48), origin.x)
  );
  const cancelCenterY = Math.max(
    24,
    Math.min(Math.max(24, (containerHeight > 0 ? containerHeight : 600) - 24), origin.y)
  );

  return (
    <div
      data-testid="cad-radial-menu-overlay"
      className="pointer-events-none absolute inset-0 z-40 overflow-hidden select-none"
    >
      <svg
        pointerEvents="none"
        className="pointer-events-none block h-full w-full"
      >
        {/* Outer translucent ring */}
        <circle
          cx={origin.x}
          cy={origin.y}
          r={RADIAL_MENU_RING_RADIUS_PX}
          fill={ringFill}
          stroke={ringStroke}
          strokeWidth={1.25}
          pointerEvents="none"
        />

        {/* Highlighted 45-degree active sector */}
        {!selection.cancelled && selection.sectorIndex !== null && (
          <path
            d={buildSectorArcPath(
              origin.x,
              origin.y,
              RADIAL_MENU_CANCEL_RADIUS_PX,
              RADIAL_MENU_RING_RADIUS_PX,
              selection.sectorIndex * 45 - 22.5,
              selection.sectorIndex * 45 + 22.5
            )}
            fill={
              darkCanvas
                ? "rgba(37, 99, 235, 0.36)"
                : "rgba(37, 99, 235, 0.24)"
            }
            stroke="rgba(59, 130, 246, 0.85)"
            strokeWidth={1.25}
            pointerEvents="none"
          />
        )}

        {/* 8-direction divider guidelines */}
        {RADIAL_MENU_ITEMS.map((item, idx) => {
          const deg = idx * 45 + 22.5;
          const rad = (deg * Math.PI) / 180;
          const x1 = origin.x + Math.sin(rad) * RADIAL_MENU_CANCEL_RADIUS_PX;
          const y1 = origin.y - Math.cos(rad) * RADIAL_MENU_CANCEL_RADIUS_PX;
          const x2 = origin.x + Math.sin(rad) * (RADIAL_MENU_RING_RADIUS_PX + 6);
          const y2 = origin.y - Math.cos(rad) * (RADIAL_MENU_RING_RADIUS_PX + 6);
          return (
            <line
              key={item.id}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={dividerStroke}
              strokeWidth={1}
              strokeDasharray="3 3"
              pointerEvents="none"
            />
          );
        })}

        {/* Center cancel radius ring */}
        <circle
          cx={origin.x}
          cy={origin.y}
          r={RADIAL_MENU_CANCEL_RADIUS_PX}
          fill={
            selection.cancelled
              ? darkCanvas
                ? "rgba(245, 158, 11, 0.28)"
                : "rgba(245, 158, 11, 0.2)"
              : darkCanvas
                ? "rgba(15, 23, 42, 0.65)"
                : "rgba(248, 250, 252, 0.82)"
          }
          stroke={
            selection.cancelled
              ? "rgba(245, 158, 11, 0.9)"
              : ringStroke
          }
          strokeWidth={1.25}
          pointerEvents="none"
        />

        {/* Guideline ray from origin to current cursor */}
        <line
          x1={origin.x}
          y1={origin.y}
          x2={cursor.x}
          y2={cursor.y}
          stroke={
            selection.cancelled
              ? darkCanvas
                ? "rgba(251, 191, 36, 0.8)"
                : "rgba(217, 119, 6, 0.85)"
              : "rgba(59, 130, 246, 0.95)"
          }
          strokeWidth={selection.cancelled ? 1.5 : 2}
          strokeDasharray={selection.cancelled ? "4 3" : undefined}
          pointerEvents="none"
        />

        <circle
          cx={origin.x}
          cy={origin.y}
          r={3.5}
          fill={selection.cancelled ? "#f59e0b" : "#3b82f6"}
          pointerEvents="none"
        />
        <circle
          cx={cursor.x}
          cy={cursor.y}
          r={4}
          fill={selection.cancelled ? "#f59e0b" : "#2563eb"}
          stroke="#ffffff"
          strokeWidth={1.25}
          pointerEvents="none"
        />
      </svg>

      {/* 8 directional labels (strictly >= 12px text-xs) */}
      {labelPositions.map((pos) => {
        const isActive =
          !selection.cancelled && selection.item?.id === pos.id;
        return (
          <div
            key={pos.id}
            data-testid={`radial-menu-item-${pos.id}`}
            data-active={isActive ? "true" : "false"}
            style={{
              left: `${pos.x}px`,
              top: `${pos.y}px`,
              transform: "translate(-50%, -50%)",
            }}
            className={`pointer-events-none absolute whitespace-nowrap rounded-md border px-2.5 py-1 text-xs font-bold shadow-sm transition-colors ${
              isActive
                ? "border-blue-400 bg-blue-600 text-white shadow-lg"
                : darkCanvas
                  ? "border-slate-600 bg-slate-900/92 text-slate-100"
                  : "border-slate-300 bg-white/95 text-slate-800"
            }`}
          >
            {pos.label}
          </div>
        );
      })}

      {/* Center cancel badge when inside cancel radius */}
      {selection.cancelled && (
        <div
          data-testid="radial-menu-cancel-badge"
          style={{
            left: `${cancelCenterX}px`,
            top: `${cancelCenterY}px`,
            transform: "translate(-50%, -50%)",
          }}
          className="pointer-events-none absolute whitespace-nowrap rounded-md border border-amber-400 bg-amber-600 px-2.5 py-1 text-xs font-bold text-white shadow-md"
        >
          キャンセル
        </div>
      )}
    </div>
  );
}
