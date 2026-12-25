# Team setup and future corrections

## One shared history

Himanshu can own the first walkthrough branch. Abhinay can own campus corrections and later features. Either person can review. Use one private team repository for working files. The reference photos and faculty materials are for review. Confirm permissions separately before sharing them outside the team.

**If a repository already exists**, both teammates should clone it. Import the ZIP contents once on a branch if necessary. Preserve existing files. Skip the new-repository commands below.

**For a new project**, one teammate runs the following in the clean extracted VJITverse folder before generating the app. Check the staged names before committing. The ZIP contains no Git history or credentials.

```sh
git init -b main
git add README.md AGENTS.md .gitignore .gitattributes SHA256SUMS.txt assets source reference campus docs prompts updates
git status --short
git commit -m "Save VJITverse R05 baseline"
git tag campus-r05
git switch -c himanshu/walkthrough
```

Create one empty **private** GitHub repository if the team wishes to share it. Invite the other teammate. Once ready to upload, replace OWNER with the owner's GitHub username and use the actual repository URL. The following commands send data to GitHub.

```sh
git remote add origin https://github.com/OWNER/VJITverse.git
git push -u origin main
git push origin campus-r05
```

The other teammate should clone the shared repository. For the initial implementation, Himanshu keeps working on `himanshu/walkthrough`. After checking the app, stage the intended changes, review the diff, commit and push that branch. Open a pull request into main. The other teammate can review the screenshots, test route and changes before merging.

## For each later change

Start with a clean working tree. If you have unsaved work, finish or preserve it on your own branch before switching. Start your new change after pulling the build that it depends on.

```sh
git status
git switch main
git pull --ff-only
git switch -c abhinay/a-block-measurements
```

1. Give each new branch a unique name. Copy `updates/TEMPLATE.md` to a descriptive file such as `updates/006-a-block.md`. Record the evidence, units, affected IDs and acceptance test. Mark it Accepted when the team confirms it.
2. Use the two prompts in `prompts/04-FUTURE-EDIT.md`. Attach the new request to the planner and review its plan before execution.
3. Run the app and build checks from the current `app/README.md`. Compare before and after from the same camera. Check the map, navigation, nearby roads, doors, signs and collisions. Review `git status` and stage only intended files. Never commit secrets or local caches.
4. Commit, push your feature branch and send a pull request for review. If two changes affect the same building, agree on one owner. A .blend or .glb file is binary. Keep one editor per model revision.

## What can be changed

| Change | Where it belongs |
| --- | --- |
| Labels, corrections to position or simple width/depth | Accepted entry in `campus/overrides.json` plus a change note |
| Roof, footprint, floors, doors, road bends, floor plans | A new version of the Blender model, matching GLB and register |
| Controls, UI, optimisation and interaction | Application branch in `app/` |
| Unverified room codes or estimates | Proposed change note until the source is confirmed |

### Phase 3 data contract

The supplied file starts empty. Antigravity must implement and test this behaviour in the web app. A JSON edit alone does not modify the Blender file or the standalone GLB.

- `baseRevision` must match the loaded model. Accept known group IDs only. Omitted fields retain the baseline. Supported fields are `label`, `originXYZm`, `widthM`, `depthM` and `source` (change note path).
- Use absolute values in metres. Width and depth must be positive and require a nonzero baseline width/depth. Validate numeric inputs. Reject stale revisions or unsupported IDs with a clear message. Do not apply a suspect change silently.
- Rebuild from the base transform on every load. Set the requested pivot directly. For a simple rectangular correction, multiply the original X scale by new width divided by draft width, and the original Z scale by new depth divided by draft depth. Retain the original Y scale. Recompute collisions, labels, destinations and map markers together. Never apply an override twice.
- The following **no-op example** uses the existing estimates for A. It illustrates the shape of an entry. Leave the shipped overrides file empty until a real correction arrives.

```json
{
  "baseRevision": "05",
  "groups": {
    "R8": {
      "label": "A Block",
      "originXYZm": [-0.5, 0, -57.5],
      "widthM": 37,
      "depthM": 59,
      "source": "docs/EDITS.md"
    }
  }
}
```

### When official drawings arrive

Check the drawing scale, units and north arrow. Confirm at least two known points and cross-check a third landmark. Record which estimates changed. Keep the old coordinate frame unless a deliberate migration is documented. A different floor count requires modelling each added or removed storey. Moving C affects the portico P and both bridges. Moving G0 affects the avenue and spawn. Moving R3 affects the divider and the wall.

For structural edits, copy the Blender file to a new revision. Preserve the root `Map ID` properties. Export the selected campus objects as a Y-up GLB with custom properties, excluding render cameras, lights and the photography backdrop. Keep the old version. Regenerate the register and road guides from the revised geometry, update the manifest used by the app, and remove overrides already baked into the replacement. Test both the original and revised versions. Never overwrite R05.

For rollback, remove an unmerged override or revert the relevant reviewed change on a new branch. Use the original baseline or Git tag to compare. Avoid rewriting shared history.
