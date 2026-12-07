---
layout: docs
menu: docs
title: Label
permalink: /docs/label.html
---

The `label` encoding channel adds a text label to each item of a mark, and places the labels so that they do not overlap each other or the other visible marks of the view. Vega-Lite compiles it to a text mark that reads the items of the labeled mark and runs the Vega [`label` transform](https://vega.github.io/vega/docs/transforms/label/). The transform tries the candidate positions of each label in order and hides a label that fits nowhere. The compiler adds no hidden mark of its own.

```js
// A single view specification
{
  "data": ... ,
  "mark": "point",
  "encoding": {
    "x": ... ,
    "y": ... ,
    "label": {"field": "Name", ...}
  },
  ...
}
```

<!--prettier-ignore-start-->
## Documentation Overview
{:.no_toc}

- TOC
{:toc}

<!--prettier-ignore-end-->

{:#label}

## Label Channel

The `label` channel is a [text channel](encoding.html#text), so its definition takes the same properties as the `text` channel: `field`, `datum`, `value`, `condition`, `format`, and `formatType`, together with `type`, `aggregate`, `bin`, and `timeUnit`. Expressions and conditions in the definition refer to the data row as `datum`, as they do on every other channel.

In addition, a label definition can contain these properties:

| Property | Type | Description |
| :-- | :-- | :-- |
| `position` | Array of [label positions](#position) | Candidate positions of each label, tried in order. The default depends on the mark. |
| `mark` | [Text mark definition](text.html#properties) without `type` | Text mark properties of the labels, such as `fontSize`, `color`, or `clip`. Expressions refer to the data row as `datum`. |
| `padding` | Number or `null` | How far, in pixels, labels may extend past the plot. If `null`, there is no limit. The default is `0`. |
| `inherit` | Channel name or array of channel names | Channels of the labeled mark that the labels use too. See [Inherit](#inherit). The default is `[]`. |

{:#marks}

## Marks

`encoding.label` can be used on `point`, `circle`, `square`, `bar`, `rect`, `line`, `trail`, and `area` marks. On `point`, `circle`, `square`, `bar`, and `rect` marks, each mark gets one label. On `line`, `trail`, and `area` marks, each data point gets one label. On any other mark, the channel is dropped with a warning.

| Mark | Default `position` |
| :-- | :-- |
| `point`, `circle`, and `square` | `top-right`, `top`, `top-left`, `left`, `bottom-left`, `bottom`, `bottom-right`, and `right`, each with an offset of `2`. |
| Vertical `bar` | `top` with an offset of `2`, then `top` with an offset of `-2`. The label moves inside the bar when there is no room above. |
| Horizontal `bar` | `right` with an offset of `2`, then `right` with an offset of `-2`. |
| Stacked `bar` | `middle` with an offset of `0`. The label is hidden when it does not fit in its segment. |
| `rect` | `middle` with an offset of `0`. |
| `line`, `trail`, and `area` | `top`, then `bottom`, each with an offset of `3`. `right`, then `left` for horizontal marks. |

{:#position}

### Position

A position is an object with an `anchor` and an `offset`.

{% include table.html props="anchor,offset" source="LabelPosition" %}

The offset is measured from the bounds of the labeled item, so a larger point gets more room: a point with a larger `size` keeps its label further from its center. A positive offset places the label outside the item. A negative offset, or the `middle` anchor, places it inside the item, where it only has to stay within the outline of its own item.

<span class="vl-example" data-name="label_scatter"></span>

The label transform sets `x`, `y`, `align`, and `baseline` of each label. Vega-Lite ignores these properties, and `dx`, `dy`, `angle`, `radius`, and `theta`, in the `mark` of a label and warns about them.

{:#bar}

### Bars

<span class="vl-example" data-name="label_bar"></span>

Vega anchors are absolute: `top` is always the top edge of a bar. A bar that grows down needs the `bottom` edge, and a horizontal bar that grows left needs the `left` edge. The compiler cannot see the data, so unless the measure is known to be non-negative, it emits two label marks that read the same bars. The first uses the default anchors and has an empty text for negative values. The second uses the opposite anchors (`bottom` or `left`) and has an empty text for positive values.

The measure is known to be non-negative when its aggregate is `count`, `distinct`, `valid`, `missing`, `variance`, `variancep`, `stdev`, or `stdevp`, or when its scale is `log`, or its scale `domain` or `domainMin` is at `0` or more. A stacked bar, a bar with a second measure channel (`y2` or `x2`), and a label with its own `position` get one label mark.

<span class="vl-example" data-name="label_bar_negative"></span>

A label with empty text still takes a little space in the layout of the transform, so the two label marks can hide some labels of each other. See [the limitations](#limitations).

{:#line-area}

### Lines, Trails, and Areas

A label on a `line`, `trail`, or `area` mark goes on the point overlay of the mark. If the mark sets `point`, the labels use those points. Otherwise, or if the mark sets `point: false`, Vega-Lite adds the overlay as `"point": "transparent"`, so the points are invisible and never block labels. The overlay is not grouped by series, so the labels of all series are placed together, and they avoid every line.

<span class="vl-example" data-name="label_line"></span>

<span class="vl-example" data-name="label_multi_line"></span>

<span class="vl-example" data-name="label_area"></span>

{:#inherit}

## Inherit

The `inherit` property lists channels of the labeled mark that the labels use too:

- `"color"`, `"fill"`, and `"stroke"` set the fill of the labels.
- `"opacity"`, `"fillOpacity"`, and `"strokeOpacity"` set the fill opacity of the labels.

A label copies the channel definition of the mark, including its scale and conditions, so the labels of a series have the color of the series. If the mark has no definition for the channel, the labels use the value in the mark definition. An opacity of `0` is not inherited, so the labels of an invisible mark stay visible. Properties in the `mark` of the label win over inherited values. Each channel is copied on its own: `inherit: "fill"` copies only a `fill` channel or mark value, so a mark that is colored through the `color` channel needs `inherit: "color"`.

<span class="vl-example" data-name="label_line_inherit"></span>

{:#avoid}

## What Labels Avoid

A label avoids

- every visible mark in the same view, which is the top-level layer or the facet cell that contains the labeled mark, including marks in nested layers, and
- the labels of the label channels that come before it.

Views in a `concat` or `repeat` do not overlap, so nothing is avoided across them. Marks that draw nothing, for example with `opacity: 0`, never block labels.

Labels are placed in layer order, and then in the order of the data, so an earlier label wins when two labels compete for the same space.

{:#label-obstacle}

### Label Obstacle

The `labelObstacle` mark property sets whether labels avoid a mark. Set it to `false` to let labels overlap the mark, for example for a highlight band or an annotation rectangle. This is a mark definition property, so it cannot be set in `config`.

{% include table.html props="labelObstacle" source="MarkDef" %}

The default is `true`, except for `area` marks, whose fill covers most of the plot. The `line` overlay of an area (`"line": true`) is a separate line mark, so labels still avoid the edge of the area.

<span class="vl-example" data-name="label_obstacle"></span>

{:#opacity}

## Opacity of Labels

The transform hides a label that fits nowhere by setting its `opacity` to `0`, and Vega runs the encoding again but not the transform when a selection changes. So a label's `opacity` mark property compiles to `fillOpacity`, and a selection condition on the opacity cannot bring hidden labels back. If the `mark` of a label sets both `opacity` and `fillOpacity`, `fillOpacity` wins and Vega-Lite warns.

Labels are not interactive.

{:#limitations}

## Limitations

- **Empty labels take space.** The `label` transform places a label with empty text as a box that is zero wide and one font size tall, and later labels avoid it. Blanking labels with a condition therefore gives fewer labels than expected, and so do the two label marks of positive and negative bars. Remove rows with a `filter` transform instead of blanking their labels. Skipping empty labels would be a change in Vega.
- **Two label marks for most bars.** The compiler cannot see the data, so it assumes that the measure of a bar can be negative and emits two label marks, with the empty-label cost above. Set a `position`, use a scale that is known to be non-negative (see [Bars](#bar)), or aggregate with `count` to get one label mark.
- **One color inside and outside a bar.** The transform chooses between inside and outside after the encoding runs, and does not record the choice, so the color of a bar label cannot depend on where the label is placed.
- **Stacked bars with a corner radius** compile to unnamed nested groups, so they cannot be labeled or avoided.
- **Zoom and pan.** Labels do not run their layout again when only the items of the base mark move, such as when a scale domain changes ([vega/vega#4385](https://github.com/vega/vega/issues/4385), open).
- **`inherit` scope.** Labels inherit only color and opacity channels. Tooltip, href, and description are not inherited, because labels are not interactive.
- **Expressions are rewritten by a scanner, not a parser.** Label expressions refer to `datum`, and the compiler rewrites those references for the label items. It leaves strings, regular expression literals, properties, and object keys alone. A `/` starts a regular expression unless it follows an operand, so a `/` right after a closing `}` is read as a regular expression.
- **Brush marks.** The brush marks of interval selections are not avoided.

{:#vega-version}

## Required Vega Version

Placement relies on the fixes [vega/vega#4383](https://github.com/vega/vega/issues/4383) (labels placed inside their item block later labels) and [vega/vega#4384](https://github.com/vega/vega/issues/4384) (labels that fit nowhere keep undefined positions). Both are merged into the Vega repository (in November 2026) but are not in a Vega release yet: the latest release, Vega 6.4.0 (`vega-label` 2.1.3), does not have them. Use the first Vega release after 6.4.0, or a build from the main branch, until then. Without the fixes, labels placed inside their item can overlap later labels, and labels that fit nowhere can affect the layout bounds.
