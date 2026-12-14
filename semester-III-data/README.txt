SEMESTER III SEED DATA — AY 2026-2027
Source: uploaded Ramaiah Institute of Technology CSE timetable, pages 1-4.

FILES
- teachers.semesterIII.json
- classes.semesterIII.json
- subjects.semesterIII.json
- rooms.semesterIII.json

IMPORTANT BEFORE IMPORTING
1. The PDF does not show student counts or room capacities. Both fields are null (unknown),
   not zero and not inferred. Add verified values when available; generation can proceed with
   capacity validation reported as pending.
2. Faculty names for lecture subjects are transcribed from each section's faculty table.
   Lab faculty are listed as initials in the PDF; initials are preserved rather than guessed.
3. The PDF does not provide email addresses. Email fields are null; no addresses are invented.
4. Preferred lecture rooms are stored on each class: A -> LHC301, B -> LHC303,
   C -> LHC304, D -> LHC305.
5. The 2026-09-15 PDF confirms one weekly DD&CO (CS32) lab for each section (course
   credit 3:0:1 and a lab block on each section grid). The source records model it as a
   two-period consecutive lab.
6. Subject codes are suffixed with -III-A/-III-B/-III-C/-III-D because the current Subject model
   uses unique subjectCode, while the same printed course code is taught by different faculty in
   different sections. Teacher.subjects uses these same suffixed codes so the existing scheduler
   fallback can match the correct section-specific faculty.
7. assignedTeachers is left empty intentionally. The scheduler uses Teacher.subjects
   as a fallback and will match the section-specific subject codes.
8. Counts are provisional from course-credit notation. Tutorials (Maths TUT / DMS TUT),
   industry talk/training, partial delivery and other special blocks are not modelled as separate
   subjects by the current generator. Review weekly counts against the timetable grid before final run.
9. The current generator treats each lab session as two consecutive periods. CSSL2 is listed as a
   practical component in the course table; confirm whether you want it scheduled as a weekly lab.
10. Confirm weekly counts and whether CSSL2 should be scheduled as a weekly lab before treating
   generated schedules as final academic timetables.
11. The official day shown in the PDF uses 55-minute periods beginning at 09:00, with breaks
    after period 2 (15 minutes) and period 4 (50 minutes). Generator defaults now preserve these
    period times. Saturday Skill Lab-II, tutorials, industry talk/training, partial delivery,
    lateral-entry, and activity blocks require separate administrator review.
