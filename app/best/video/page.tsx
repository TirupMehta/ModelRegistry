import type { Metadata } from "next"
import SpecialistBoardPage, { specialistBoardMeta } from "@/components/specialist-board"
import { withShare } from "@/lib/share"
import { requireSpecialistBoard } from "@/lib/specialist"

export const revalidate = false

const board = requireSpecialistBoard("video")
export const metadata: Metadata = withShare(specialistBoardMeta(board), { page: "/best/video" }, "/best/video")

export default function VideoBoardPage() {
  return <SpecialistBoardPage board={board} />
}
