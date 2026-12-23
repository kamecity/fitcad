import { prisma } from "@/lib/prisma";
import { getOrCreateSystemConfig } from "@/lib/quota";
import {
  DEFAULT_LEGAL_NOTICE,
  normalizeLegalNoticeConfig,
  type LegalNoticeConfig,
} from "@/lib/legal";

export async function getLegalNoticeConfig(): Promise<LegalNoticeConfig> {
  try {
    const sysConfig = await getOrCreateSystemConfig();
    return normalizeLegalNoticeConfig(sysConfig.legalNoticeJson);
  } catch {
    return DEFAULT_LEGAL_NOTICE;
  }
}

export async function saveLegalNoticeConfig(
  input: Partial<LegalNoticeConfig>
): Promise<LegalNoticeConfig> {
  const normalized = normalizeLegalNoticeConfig(input);
  await getOrCreateSystemConfig();
  await prisma.systemConfig.update({
    where: { id: "default" },
    data: {
      legalNoticeJson: normalized as unknown as object,
    },
  });
  return normalized;
}
