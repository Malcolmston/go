# Upstream coverage

Pinned oracle: docx@9.24.0, installed with npm ci. The harness builds a real
DOCX with upstream Packer.toBuffer and a DOCX with the compiled Go module,
then independently unzips and parses each actual document with pinned
fflate and XML DOM parser dependencies.

| Upstream surface | Go surface |
|---|---|
| Document({sections, title, creator, description}) | Document / NewDocument / AddParagraph |
| Paragraph({text,children,heading,alignment,spacing,pageBreakBefore}) | Paragraph / NewParagraph |
| TextRun({text,bold,italics,underline,color,font,size,break}) | TextRun / NewTextRun |
| Packer.toBuffer | ToBuffer / Document.Bytes |
| Invalid color and negative size | Validate / packing errors |

Case outcomes include paragraph order, ordered editable text and break
segments, direct formatting, heading style references and existence, explicit
metadata and default section dimensions/margins. The comparator requires
actual body XML, content types and package relationships. ZIP byte equality,
style inheritance, visual appearance, metadata defaults and unsupported
document features are not part of the corpus. Unexpected mismatches fail
the run and are recorded in parity.json.
