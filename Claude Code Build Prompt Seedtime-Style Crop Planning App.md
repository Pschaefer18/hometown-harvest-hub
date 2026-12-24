# Claude Code Build Prompt: Seedtime-Style Crop Planning App

Dec 22, 2026 · @Paul

Add two things to the existing Hometown Harvest admin app (hometownharvesthub): a **Master Crop Plan** built from Notion, with a seed order, and a **Layout** section with beds, bed patterns, bed recipes and a timeline.

## 0. Instructions to Claude Code

- This is an existing app that manages orders, greenhouse tracking, cooler tracking and inventory, with data in Firestore. Extend it. Do not start a new project.
- Read the codebase first. Reuse its framework, auth, navigation, styling and data conventions.
- Before writing code, show me your plan, the new Firestore collections and any new libraries. Wait for my approval.
- Do not change how existing features behave or how existing data is stored without asking.
- Build in the milestones in Section 8. After each one, run the app and tests and summarize what works.
- Seedtime is a reference for behavior only. Do not copy its branding, text or crop database.

## 1. Scope

| Build | Do not build |
| --- | --- |
| Notion sync into one master crop plan | Weather |
| Seed counts and seed order | Garden import or export |
| Visual bed layout | Task lists |
| Default crop spacing patterns | Journal |
| Cross-section bed recipes | Month-grid calendar view |
| Notion-style timeline | Harvest records and analytics |

## 2. Notion sync

- I keep separate Notion databases for each restaurant and market. The app reads all of them and merges them into the master plan.
- A settings page lists each database, its outlet name and which Notion property maps to each app field: crop, variety, quantity, unit, begin date, end date and price.
- Each database has a setting for what quantity means: per week or season total.
- Sync is one-way (Notion to app), started with a **Sync now** button. Show what will be added, changed or removed before applying it.
- Call the Notion API from the server only, and keep the token in secrets. Use the current API version, handle data sources and pagination, and respect rate limits.
- Match rows by crop and variety. List unmatched names for me to link once, then remember the link.
- A sync never overwrites fields entered in the app, such as spacing patterns, yields and seed details.

## 3. Master Crop Plan table

One row per crop and variety. It is sortable, filterable and editable.

| Group | Fields |
| --- | --- |
| Crop | Name, variety, family, direct seed or transplant |
| Demand | Quantity and dates by outlet, total quantity, price |
| Space | Yield per bed-foot, bed-feet required, bed-feet placed, bed-feet remaining |
| Timing | Days to maturity, weeks in nursery, harvest window, successions, interval |
| Layout | Default pattern for 30" beds, default pattern for 40" beds, color |
| Seed | Seeds or plants needed, overage, seeds per cell, pack size, supplier, price, on hand, order status |
|  |  |

- **Bed-feet required** = demand ÷ yield per bed-foot. It can be overridden.
- Starting yields for 30" beds: carrots 3 lb, onions 3.5 lb, sweet potatoes 3.9 lb (350 lb per 90 ft), potatoes 2.2 lb (200 lb per 90 ft).
- Selecting rows offers **Open in timeline** and **Add to layout**. Dates are calculated backward from the outlet’s begin date using days to maturity and nursery time.
- I’d like to drag from the timeline and have indication that the crop is planted, showing me the name of the bed that it’s planted in. I’d also like an indication when the target yield is satisfied or how much total yield I’m at with what is currently in planted in the layout space like 1000lbs/1500lbs reached.

## 4. Seed count and seed order

- Plants per planting = bed-feet × rows × 12 ÷ in-row spacing in inches.
- Seeds = plants × seeds per cell (or per spot) × (1 + overage). Round up.
- Direct-seeded crops can use seeds per row-foot instead.
- Count from placed plantings and recipes. For demand not yet placed, estimate from bed-feet remaining and the default pattern.
- Support crops ordered by weight or as live material: potatoes, sweet potato slips, ginger, turmeric, onion plants and strawberries.
- The **Seed Order** view groups by supplier and subtracts stock on hand. It rounds up to whole packs, shows cost and tracks to order, ordered and received. Reuse the existing inventory feature where it fits.

## 5. Layout

A new **Layout** section in the admin navigation, matching Seedtime’s layout behavior except as noted here.

### 5.1 Beds and canvas

- A scaled 2D map with pan and zoom. Draw, move, rotate, duplicate and name beds; group them into blocks or fields.
- Beds are 30" wide by default. Any bed can be set to 40" or another width. Length is set per bed (default 90 ft).
- Landmarks (buildings, trees, paths) and layers that can be hidden or locked.
- A date slider shows what occupies each bed on any day, and where the gaps are.
- Warn when two plantings need the same space at the same time.
- Show past crop families per bed and warn on repeats.

### 5.2 Default patterns and quick fill

- A pattern is defined per crop and bed width: number of rows, each row’s position across the bed, in-row spacing and staggered or not. Example: head lettuce, 3 rows, 8" spacing.
- Quick fill: click a bed, pick a crop, then choose **Full bed**, **Remaining space** or a number of feet. No dragging individual plants.
- Change a planting’s length by dragging its end or typing feet. Plant counts, seed counts and bed-feet update immediately.
- Editing the pattern on one planting does not change the crop default. Offer **Reset to default** and **Save as new default**.
- If a crop has no pattern for a bed width, ask for one. Never stretch a 30" pattern onto a 40" bed.

### 5.3 Bed recipes

A recipe is a cross-section of a bed, stretched along any length. It is not a sequence of separate crop rectangles.

- Each recipe has a name, a bed width and a list of rows. Each row has a position in inches, a crop, a variety and in-row spacing.
- The editor shows the cross-section, and rows can be dragged sideways.
- Example for a 30" bed: carrots at 6", beets at 15", carrots at 24".
- Apply a recipe to a full bed or part of one, then drag or type to change its length.
- Each crop keeps its own seeding and harvest dates. The space stays occupied until the last one is finished, and finished rows disappear on the date slider.
- Mixed-bed yield and bed-feet count by row: yield per row-foot = the crop’s yield per bed-foot ÷ rows in its default pattern.
- A recipe can be edited for one planting without changing the saved recipe.

## 6. Timeline

Style it like Notion’s timeline view, shown alongside the layout.

- A collapsible table of names on the left and horizontal bars on the right.
- Zoom by day, week, two weeks, month, quarter or year, with a **Today** button.
- Drag a bar to move it. Drag either end to change its length.
- Bars show nursery, growing and harvest periods.
- Group by bed or by crop. Plantings without a bed sit in an **Unplaced** group.
- The timeline and layout stay in sync: selecting a bar highlights its bed, and the date slider appears as a line on the timeline.
- Frost dates are two manual settings shown as vertical lines.
- I’ll plan on assigning planting and harvest dates myself later. I just need the fields exist in my master database.

## 7. Data

Adapt names to the existing Firestore structure: crops (master rows), demand (one per outlet line, with its Notion page ID), patterns, recipes, beds, landmarks, plantings (bed, start foot, length, dates, pattern or recipe copy) and seed orders. Keep all date, spacing and seed math in pure functions with unit tests.

### 7.1 Presets

Data on DTM, seeding date, planting date, transplanting date, harvest date for each crop should be stored in firestore and when this crop exists in the master plan, these fields can be viewed and edited in the app. I want you to browse Johnny’ s Selected Seeds and make sure you have covered all varieties of vegetables and flowers that they offer.

## 8. Build order

1. Read the codebase and propose the data model.
2. Notion sync and the Master Crop Plan table.
3. Seed counts and seed order.
4. Beds and layout canvas.
5. Crop patterns and quick fill.
6. Timeline.
7. Bed recipes.
8. Rotation warnings and polish.

## 9. Acceptance checks

- Syncing the same data twice creates no duplicates and keeps app-entered fields.
- 135 lb of carrots at 3 lb per bed-foot shows 45 bed-feet required.
- A full 90 ft bed of head lettuce (3 rows, 8" spacing) shows 405 plants. With 1 seed per cell and 10% overage, it needs 446 seeds.
- Filling a bed takes three clicks or fewer.
- Shortening a planting updates the seed order and bed-feet remaining.
- The carrot and beet recipe, set to 40 ft, shows 80 row-feet of carrots and 40 of beets.

## 10. Questions to ask me before building

- What are the exact Notion property names in each database?
- Which beds are 40", and what are their lengths?
- What rows and spacing should each crop start with on each bed width?
