---
title: London 3D Art Brief
tags:
  - art
  - production
status: archived
---

# London 3D Art Brief

The first asset delivery serves the three London scenes in [[Production Quality Backlog#First graphics deliverable]]. Use the project boards for silhouette and finish. Assets must read from normal gameplay distance as well as an internal photo close-up. Texture and geometry budgets are the starting limits in [[Art Direction]]. Quantify any hero-character exception before committing to the kit.

## First delivery

| Asset                                     | What to deliver                                                                                                                                                                                                                                                                                                                                         | How it is accepted                                                                                                                                                                                   |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hackney Classic                           | One finished original taxi. Keep the existing cabin volume and play footprint. Give the front, back and sides distinct bevel silhouettes, tyre and wheel wells, checker livery, deep window frames, distinct clear lamps, normal/roughness surface separation, roof sign and readable interior. Deliver editable livery and paint mask.                 | Corner and pickup views show the yellow cab clearly in sun and shadow. Door, wheels, steering, driver and lights move correctly in game. Cabin, chase and garage hold up with a second paint scheme. |
| Player persona and first active passenger | An expressive seated driver (the player's persona, see [[Persona]]) and one distinct active fare with visible brows, eyes, hair, cloth shapes and hands. Provide a small face decal sheet and silhouettes that read at street distance. Supply the seated drive and reaction poses and the fare's hail, run, jump, board and exit poses or short clips. | Pickup framing shows who is driving and who is boarding. Hands reach the door/seat, shoes plant at the kerb, and limbs clear the cab. Review the same motion at game size and phone distance.        |
| Supporting pedestrians                    | A first batch with three distinct body/outfit silhouettes and reusable idle, walk, clear-the-way and cheer poses. Keep simple interchangeable clothes, palette masks, face art and shared UV layout.                                                                                                                                                    | Staged crowd looks varied, and an eligible passenger is clear among pedestrians. First assembled background variants fit the 600-triangle budget.                                                    |
| London double-decker                      | One clearly recognisable red double-decker traffic silhouette. Make both decks readable and provide a distinct windscreen, lights, front/rear and side forms, with original route labels and a shared vehicle atlas region.                                                                                                                             | Looks like London in the bridge traffic frame and reads immediately from either direction in a driving gap.                                                                                          |
| Westminster skyline                       | Refine Elizabeth Tower/Parliament first, with readable clock faces, grounded base and unmistakable main silhouette. Design the characteristic Westminster Bridge parapet, piers, low arch silhouette and lamps to fit the authoritative deck, snapping points and clearance.                                                                            | The skyline and bridge still read on phone and from actual approaches. Photo work reveals silhouette detail and no floating or embedded joints.                                                      |

## Scale after the first delivery

- Bring the Thames Roadster, Soho Hopper and the remaining traffic variants up to the accepted cab and bus standard. Complete the eligible cosmetic mounts and swap parts in [[Asset Backlog]].
- Finish the modular passenger/crowd kit, with the persona kit as the player figure. Produce the four missing garment variants and practical low-detail assemblies. Expand the animal library only where a recognisable creature will regularly appear in play.
- Round out the London landmark roster, starting with the Eye, Abbey and Trafalgar. Produce facade variants, roof pieces, kerbside props, foliage silhouettes, waterfront furniture and boats by their value to the current routes. See [[Asset Backlog]] for the named inventory.

## Delivery format

Provide editable Blender source, final GLB, the working texture layers and packed game maps, references and credits. Use metres, +X forward and Y-up in the exported game model, with the ground contact at zero. Check the original [[Vehicles and Characters#Files and nodes]] for mount/material names and the [[Tripo Queue]] for fit, budgets and source boards. The baseline ceilings are 6k triangles per player cab, 3k per traffic vehicle, 600 per assembled crowd pedestrian and 15k per landmark.

Player car delivery needs `body`, `wheel_fl/fr/rl/rr`, `steer_fl/fr`, `driver_seat`, `steering_wheel` and `door_l` split and correctly pivoted. Use separate paint, trim, glass, light, interior and plate roles. Body/cosmetic materials need editable paint masks, and the single UV0 base-colour atlas should stay neutral on tintable surfaces. Keep baked dirt subtle. Check the same atlas on a standard yellow cab, an equipped paint colour and a remote cab. The current projected Hackney finish is a temporary validation asset. For crowds, keep skin and shirt tint mask and existing separately posed arm pivots until the new shared animation path has been accepted.

Review the game import in the matching photo preset and a drive through the same area. Record triangles, Atlas maps, mounts, animation/pose names, and phone fallback. Render-only preview material, logo and working title elements from the boards stay out of the game export.
