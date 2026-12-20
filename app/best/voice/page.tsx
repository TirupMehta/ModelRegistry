import type { Metadata } from "next"
import SpecialistBoardPage, { specialistBoardMeta } from "@/components/specialist-board"
import { withShare } from "@/lib/share"
import { requireSpecialistBoard } from "@/lib/specialist"

export const revalidate = false

const board = requireSpecialistBoard("voice")
export const metadata: Metadata = withShare(specialistBoardMeta(board), { page: "/best/voice" }, "/best/voice")

export default function VoiceBoardPage() {
  return <SpecialistBoardPage board={board} />
}
