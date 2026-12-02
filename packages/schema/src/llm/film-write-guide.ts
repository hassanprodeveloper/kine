// `film.writeGuide` step output (DL-97 (4)): Claude writes the film guide markdown. Core validates headings and length.
import * as z from "zod";

export const FilmWriteGuideOutputSchema = z.strictObject({ markdown: z.string().trim().min(1) });
export type FilmWriteGuideOutput = z.infer<typeof FilmWriteGuideOutputSchema>;
