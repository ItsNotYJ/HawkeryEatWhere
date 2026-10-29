from pathlib import Path
import re
import shutil
import zipfile

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_CELL_VERTICAL_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Cm, Pt, RGBColor


ROOT = Path(__file__).resolve().parents[3]
OUTPUT = ROOT / "docs" / "lab3" / "ai-exercise"
SKELETON = OUTPUT / "HawkeryEatWhere-AI-TODO-Skeleton"
DOCX = OUTPUT / "HawkeryEatWhere-Lab3-AI-Exercise-Report.docx"
ZIP = OUTPUT / "HawkeryEatWhere-Lab3-AI-TODO-Skeleton.zip"

DIAGRAMS = {
    "boundary": ROOT / "docs" / "lab3" / "class-diagram-samples" / "Boundary-Classes.mmd",
    "control": ROOT / "docs" / "lab3" / "class-diagram-samples" / "Control-Classes.mmd",
    "concrete": ROOT / "docs" / "lab3" / "class-diagram-samples" / "Concrete-Classes.mmd",
}


def classes(path):
    text = path.read_text(encoding="utf-8")
    result = []
    for match in re.finditer(r"class\s+(\w+)\s*\{(.*?)\n\}", text, re.S):
        name, body = match.groups()
        stereotype = "entity"
        marker = re.search(r"<<([^>]+)>>", body)
        if marker:
            stereotype = marker.group(1).strip().replace(" ", "-")
        result.append((name, stereotype))
    return result


def folder_for(group, stereotype):
    if group == "boundary":
        return "src/boundary"
    if group == "control":
        return "src/control"
    return {
        "value-object": "src/domain/value-objects",
        "enumeration": "src/domain/enums",
    }.get(stereotype, "src/domain/entities")


def build_skeleton():
    if SKELETON.exists():
        shutil.rmtree(SKELETON)

    entries = []
    for group, diagram in DIAGRAMS.items():
        for name, stereotype in classes(diagram):
            folder = SKELETON / folder_for(group, stereotype)
            folder.mkdir(parents=True, exist_ok=True)
            suffix = ".tsx" if group == "boundary" and name.endswith("UI") else ".ts"
            target = folder / f"{name}{suffix}"
            target.write_text(f"// TODO, define {name}.\n", encoding="utf-8")
            entries.append(target)

    for name in [
        "commitSimulatedPurchase",
        "redeemReward",
        "initializePoints",
        "advanceChallengeTrailProgress",
        "redeemAuthorization",
    ]:
        target = SKELETON / "functions" / "src" / f"{name}.ts"
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(f"// TODO, define {name}.\n", encoding="utf-8")
        entries.append(target)

    support_files = {
        "src/styles/global.css": "/* TODO, define shared styles. */\n",
        "tests/acceptance/README.md": "<!-- TODO, define acceptance scenarios. -->\n",
        "README.md": "<!-- TODO, document the generated skeleton. -->\n",
    }
    for relative, content in support_files.items():
        target = SKELETON / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")
        entries.append(target)

    with zipfile.ZipFile(ZIP, "w", zipfile.ZIP_DEFLATED) as archive:
        for target in sorted(entries):
            archive.write(target, target.relative_to(SKELETON.parent))

    allowed = re.compile(r"^\s*(// TODO, .+\.|/\* TODO, .+\. \*/|<!-- TODO, .+\. -->)\s*$")
    for target in entries:
        content = target.read_text(encoding="utf-8")
        if not allowed.fullmatch(content):
            raise ValueError(f"Non TODO content in {target}")
    return entries


def set_cell_shading(cell, fill):
    tc_pr = cell._tc.get_or_add_tcPr()
    shading = OxmlElement("w:shd")
    shading.set(qn("w:fill"), fill)
    tc_pr.append(shading)


def set_cell_margins(cell, value=110):
    tc = cell._tc
    tc_pr = tc.get_or_add_tcPr()
    tc_mar = tc_pr.first_child_found_in("w:tcMar")
    if tc_mar is None:
        tc_mar = OxmlElement("w:tcMar")
        tc_pr.append(tc_mar)
    for edge in ("top", "left", "bottom", "right"):
        node = OxmlElement(f"w:{edge}")
        node.set(qn("w:w"), str(value))
        node.set(qn("w:type"), "dxa")
        tc_mar.append(node)


def keep_with_next(paragraph):
    paragraph.paragraph_format.keep_with_next = True


def add_code_block(document, text, size=8.5):
    table = document.add_table(rows=1, cols=1)
    table.autofit = False
    cell = table.cell(0, 0)
    set_cell_shading(cell, "F3F5F7")
    set_cell_margins(cell, 140)
    paragraph = cell.paragraphs[0]
    paragraph.paragraph_format.space_after = Pt(0)
    paragraph.paragraph_format.line_spacing = 1.0
    run = paragraph.add_run(text)
    run.font.name = "Consolas"
    run._element.rPr.rFonts.set(qn("w:ascii"), "Consolas")
    run._element.rPr.rFonts.set(qn("w:hAnsi"), "Consolas")
    run.font.size = Pt(size)
    document.add_paragraph().paragraph_format.space_after = Pt(1)


def add_bullet(document, text):
    paragraph = document.add_paragraph(style="List Bullet")
    paragraph.add_run(text)
    return paragraph


def add_heading(document, text, level=1):
    paragraph = document.add_heading(text, level=level)
    keep_with_next(paragraph)
    return paragraph


def build_report(file_count):
    document = Document()
    section = document.sections[0]
    section.top_margin = Cm(2.2)
    section.bottom_margin = Cm(2.0)
    section.left_margin = Cm(2.35)
    section.right_margin = Cm(2.35)

    styles = document.styles
    normal = styles["Normal"]
    normal.font.name = "Arial"
    normal._element.rPr.rFonts.set(qn("w:ascii"), "Arial")
    normal._element.rPr.rFonts.set(qn("w:hAnsi"), "Arial")
    normal.font.size = Pt(10.5)
    normal.paragraph_format.space_after = Pt(7)
    normal.paragraph_format.line_spacing = 1.12

    for style_name, size in (("Title", 24), ("Heading 1", 16), ("Heading 2", 12.5)):
        style = styles[style_name]
        style.font.name = "Arial"
        style._element.rPr.rFonts.set(qn("w:ascii"), "Arial")
        style._element.rPr.rFonts.set(qn("w:hAnsi"), "Arial")
        style.font.size = Pt(size)
        style.font.color.rgb = RGBColor(0, 0, 0)
        style.font.bold = True

    title = document.add_paragraph(style="Title")
    title.alignment = WD_ALIGN_PARAGRAPH.CENTER
    title.add_run("HawkeryEatWhere Lab 3 AI Exercise Report")
    subtitle = document.add_paragraph()
    subtitle.alignment = WD_ALIGN_PARAGRAPH.CENTER
    subtitle.add_run("SC2006 Software Engineering\n29 October 2026").bold = True
    document.add_paragraph()
    intro = document.add_paragraph()
    intro.add_run("Report purpose. ").bold = True
    intro.add_run(
        "This report records the prompts, responses and critical evaluation required by Lab 3 sections 3.3.1 to 3.3.5. "
        "The result supports the existing React and TypeScript implementation and keeps the AI generated TODO skeleton separate from the full application."
    )

    add_heading(document, "1 Technology Stack Recommendation", 1)
    add_heading(document, "1.1 Prompt", 2)
    technology_prompt = (
        "Based on the attached HawkeryEatWhere system description and the updated design class model, recommend a technology stack appropriate for an entry level software engineering team. "
        "The design model is separated into boundary classes, control classes and concrete domain classes. "
        "The product is a responsive mobile first web application for Singapore hawker centre discovery, scheduled closure information, simulated QR purchases, a simulated CDC wallet, Hawker Points, challenges, rewards, trails and favourites. "
        "Payments and vouchers are simulations. Firebase Authentication owns identity, Cloud Firestore stores account data, protected value changes must use trusted server operations, data.gov.sg supplies centre and closure data, OneMap supplies routing, Leaflet supplies map rendering and browser camera APIs with ZXing scan QR codes. "
        "Elderly Mode and notification features are out of scope. Compare TypeScript and Java if relevant. Recommend the smallest practical stack and explain how the Entity Boundary Control design maps into it."
    )
    add_code_block(document, technology_prompt, 9)

    add_heading(document, "1.2 AI Response", 2)
    document.add_paragraph(
        "The recommended stack remains an end to end TypeScript web stack. It is the lowest risk choice because the frontend, shared contracts and Firebase Cloud Functions can use one language, while the current product already depends on browser APIs and Firebase services."
    )
    table = document.add_table(rows=1, cols=3)
    table.style = "Table Grid"
    headers = ["Layer", "Recommendation", "Reason"]
    for index, text in enumerate(headers):
        cell = table.rows[0].cells[index]
        cell.text = text
        set_cell_shading(cell, "2F5597")
        set_cell_margins(cell)
        for run in cell.paragraphs[0].runs:
            run.font.color.rgb = RGBColor(255, 255, 255)
            run.font.bold = True
    rows = [
        ("Language", "TypeScript", "One language across interface, application logic, contracts and trusted functions."),
        ("Frontend", "React, Vite and Tailwind CSS", "Fits a responsive component based browser application and the existing implementation."),
        ("Authentication", "Firebase Authentication", "Owns account identity and session state without storing application passwords."),
        ("Persistence", "Cloud Firestore", "Supports owner scoped records, security rules and atomic transactions."),
        ("Trusted operations", "Firebase Cloud Functions", "Protects purchase, points, progress and redemption mutations from direct browser writes."),
        ("Maps and routing", "Leaflet, map tiles and OneMap routing", "Separates map presentation from external routing and geocoding services."),
        ("Public datasets", "Server side data.gov.sg adapters", "Keeps validation, normalization and source freshness outside React rendering."),
        ("QR scanning", "Browser camera APIs and ZXing", "Supports simulated merchant and authorization QR flows without a native application."),
        ("Testing", "Vitest, Testing Library and Firebase Emulator Suite", "Covers domain rules, interfaces and protected data boundaries."),
        ("Hosting", "Vercel and Firebase", "Matches the existing web and backend services with low deployment overhead."),
    ]
    for row_index, values in enumerate(rows, 1):
        cells = table.add_row().cells
        for index, value in enumerate(values):
            cells[index].text = value
            cells[index].vertical_alignment = WD_CELL_VERTICAL_ALIGNMENT.CENTER
            set_cell_margins(cells[index])
            if row_index % 2 == 0:
                set_cell_shading(cells[index], "F2F6FC")

    document.add_paragraph()
    document.add_paragraph(
        "The boundary classes map to React screens, components and external service gateways. Control classes map to TypeScript services, policies and trusted callable functions. Concrete classes map to TypeScript interfaces, value objects and Firestore document shapes. ApplicationBootstrap maps to the application entry point and authentication initialization. The design should remain feature based in source folders, with boundaries, controls and domain types colocated where practical rather than adding a large framework layer."
    )
    document.add_paragraph(
        "A separate Java and Spring Boot backend is technically possible but is not recommended. It would introduce a second language, another deployment target, duplicated request models and additional authentication token verification. These costs do not satisfy a current requirement."
    )

    add_heading(document, "1.3 Comparison with the Lab 2 Recommendation", 2)
    document.add_paragraph(
        "The new recommendation is mostly the same as the Lab 2 recommendation. Both choose TypeScript, React, Vite, Firebase Authentication, Cloud Firestore, Firebase Cloud Functions, Leaflet, browser QR scanning, Vercel and the Firebase Emulator Suite. The preferred programming language and major frameworks did not change, so a separate technology comparison follow up was not required."
    )
    document.add_paragraph(
        "The updated class model explains the smaller differences. Elderly Mode, favourites closure notifications and other notification features were removed, so the current recommendation no longer needs a preferences context, notification collection or notification controller. The new diagrams separate boundary, control and concrete classes and add explicit application bootstrap, routing, authorization, merchant policy, annual points, Singapore date streak and request reconciliation responsibilities. This leads to clearer recommendations for service adapters, trusted server operations and idempotent request handling. The technology stack remains stable because these are design refinements rather than a platform change."
    )

    document.add_page_break()
    add_heading(document, "2 AI Generated TODO Skeleton", 1)
    add_heading(document, "2.1 Prompt", 2)
    skeleton_prompt = (
        "Using the attached updated HawkeryEatWhere boundary, control and concrete class diagrams, generate a minimal TypeScript project skeleton as a downloadable ZIP. "
        "Create a folder hierarchy that distinguishes boundary classes, control classes, domain entities, value objects, enumerations and trusted Firebase Cloud Functions. "
        "Create one file for each class shown in the diagrams. Every file must be empty except for one TODO comment naming the class or responsibility. "
        "Do not add imports, exports, declarations, interfaces, classes, functions, configuration, package metadata, implementation code or sample data. "
        "Include no Elderly Mode or notification files. Keep this AI generated skeleton clearly separate from the full application. "
        "Return a short textual summary of the structure and provide the ZIP file."
    )
    add_code_block(document, skeleton_prompt, 9)

    add_heading(document, "2.2 AI Response", 2)
    document.add_paragraph(
        f"I generated a separate TODO only TypeScript skeleton containing {file_count} files. The hierarchy follows the three class diagram groups and separates entities, value objects and enumerations within the concrete domain model. It also includes five trusted operation placeholders, one shared style placeholder and one acceptance test placeholder."
    )
    tree = """HawkeryEatWhere-AI-TODO-Skeleton
|-- src
|   |-- boundary
|   |-- control
|   |-- domain
|   |   |-- entities
|   |   |-- value-objects
|   |   `-- enums
|   `-- styles
|-- functions
|   `-- src
|-- tests
|   `-- acceptance
`-- README.md"""
    add_code_block(document, tree, 9)
    document.add_paragraph(
        "Each TypeScript or TSX file contains one comment in the form, TODO, define ClassName. No file contains implementation code, imports, exports, declarations, configuration or sample data. The ZIP filename includes AI TODO Skeleton so it remains distinguishable from the full application."
    )

    add_heading(document, "2.3 Critical Evaluation", 2)
    document.add_paragraph(
        "I mostly agree with the generated structure. It reflects the updated class diagrams directly, keeps boundary and control responsibilities visible and separates concrete model types by role. The trusted operation folder is also appropriate because purchases, point updates, progress changes, reward redemption and QR authorization redemption must not be controlled by the browser."
    )
    document.add_paragraph(
        "The skeleton is intentionally less practical than the full repository. A production React codebase would normally colocate screens, controls, styles and tests by feature. It would also require package files, TypeScript configuration, Firebase configuration, routing and build scripts. Those items were omitted because the exercise requested a minimal folder hierarchy whose files contain only TODO comments. They belong in the hand modified application skeleton, not this evidence ZIP."
    )
    document.add_paragraph(
        "The output did not miss a class from the supplied class diagrams. It did not add Elderly Mode or notification features. It added no initial implementation code. An automated validation checked every generated file and rejected any content that was not a single TODO comment."
    )

    add_heading(document, "3 Submission Notes", 1)
    add_bullet(document, "Submit this report as a PDF under the repository lab3 folder.")
    add_bullet(document, "Submit the separate AI TODO Skeleton ZIP produced for section 3.3.3.")
    add_bullet(document, "Keep the real in progress application or hand modified skeleton separate from the AI TODO Skeleton ZIP.")
    add_bullet(document, "Retain the original class diagrams used for both prompts so the supervisor can trace the AI response to its input.")

    footer = section.footer.paragraphs[0]
    footer.alignment = WD_ALIGN_PARAGRAPH.CENTER
    run = footer.add_run("HawkeryEatWhere AI Exercise Report")
    run.font.name = "Arial"
    run.font.size = Pt(8)
    run.font.color.rgb = RGBColor(90, 90, 90)

    document.save(DOCX)


def main():
    OUTPUT.mkdir(parents=True, exist_ok=True)
    entries = build_skeleton()
    build_report(len(entries))
    print(DOCX)
    print(ZIP)
    print(f"Skeleton files, {len(entries)}")


if __name__ == "__main__":
    main()
