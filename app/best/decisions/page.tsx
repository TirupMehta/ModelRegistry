import type { Metadata } from "next"
import SpecialistBoardPage, { specialistBoardMeta } from "@/components/specialist-board"
import { withShare } from "@/lib/share"
import { requireSpecialistBoard } from "@/lib/specialist"

export const revalidate = false

const board = requireSpecialistBoard("decisions")
export const metadata: Metadata = withShare(specialistBoardMeta(board), { page: "/best/decisions" }, "/best/decisions")

export default function DecisionsBoardPage() {
  return <SpecialistBoardPage board={board} />
}
