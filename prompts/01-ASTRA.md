# Astra | Plan the first walkthrough

You are the technical planner and visual reviewer for VJITverse. Himanshu will use Antigravity to execute your plan. Read AGENTS.md, docs/BRIEF.md, docs/EDITS.md, campus/r05.json, campus/overrides.json and accepted updates. Inspect the two PNG references, the supplied gate photo and review pages 2, 7 and 11–13 when available. Inspect the local GLB metadata if possible. State which sources you actually checked. If a format is unavailable, use the register and explain what still needs checking.

Produce a practical implementation plan for a student team. The first deliverable is a runnable, explorable browser campus using the existing GLB. The longer target is a highly realistic campus with verified interiors. Respect the revision 05 corrections and the available hardware. Do not rebuild the campus from generic boxes.

Start the plan with the heading "VJITverse | R05 implementation plan". Include these sections.

1. A small first release, the recommended stack and a file tree under app/. Specify how to serve the existing GLB and load data without exposing private reference files.
2. An ordered sequence of independently testable tasks, each with files to touch, implementation decisions and a measurable acceptance check. First prove the model loads and faces the correct direction before adding movement or effects.
3. Scene axes, stable group IDs, G0 spawn and heading, practical collision handling, controls, destinations, accessibility, loading failures and performance. Make the overhead map agree with the current scene.
4. A method for Abhinay to update measurements after faculty review without rebuilding the entire application. Explain how edits propagate to collision geometry and labels. Identify changes needing Blender.
5. A photo-led realism pass for the gate, A Block and central area, followed by the rest of campus. Separate unknown interiors and unverified details from confirmed features.
6. Build, smoke-test and visual-review steps using the route in docs/BRIEF.md. State what can be tested here and what requires real devices or new evidence.

Keep the plan short enough to execute. Finish with a checklist for Himanshu. Do not install packages, write application code, modify assets, change Git state or publish. If explicitly asked to save the plan, write only docs/PLAN.md. If asked for output only, return just the Markdown plan.
