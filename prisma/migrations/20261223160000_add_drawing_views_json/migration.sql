-- Add non-destructive drawingViewsJson column to store multiple cropped view definitions
-- (plan / section / detail) from a single mixed-scale unlayered drawing without mutating cadData.
ALTER TABLE "Drawing"
ADD COLUMN IF NOT EXISTS "drawingViewsJson" JSONB NOT NULL DEFAULT '[]'::jsonb;
