---
layout: docs
menu: docs
title: Label
permalink: /docs/label.html
---

The `label` encoding channel adds a text label to each item of a `point`, `circle`, or `square` mark. Vega-Lite compiles it to a text mark that reads the items of the labeled mark and runs the Vega [`label` transform](https://vega.github.io/vega/docs/transforms/label/). The transform tries the candidate positions of each label in order and hides a label that fits nowhere without overlapping something. No hidden mark is added: the labels are placed around the items that the view already draws.

```js
// A single view specification
{
  "data": ... ,
  "mark": "point",
  "encoding": {
    "x": ... ,
    "y": ... ,
    "label": {"field": "Name", "type": "nominal", ...}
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

The `label` channel is a [text channel](encoding.html#text), so its definition takes the same properties as the `text` channel: `field`, `datum`, `value`, `condition`, `format`, and `formatType`. Expressions and conditions in the definition refer to the data row as `datum`, as they do on every other channel.

In addition, a label definition can contain these properties:

| Property | Type | Description |
| :-- | :-- | :-- |
| `position` | Array of [label positions](#position) | Candidate positions of each label, tried in order. The default tries the eight sides and corners around the item, starting at the top right, with an offset of 2 pixels. |
| `mark` | [Text mark definition](text.html#properties) without `type` | Text mark properties of the labels, such as `fontSize`, `color`, or `clip`. Expressions refer to the data row as `datum`. |
| `padding` | Number or `null` | How far, in pixels, labels may extend past the plot. If `null`, there is no limit. The default is `0`. |

{:#position}

### Position

A position is an object with an `anchor` and an `offset`.

{% include table.html props="anchor,offset" source="LabelPosition" %}

The offset is measured from the bounds of the labeled item, so a larger point gets more room: a point with a larger `size` keeps its label further from its center.

<span class="vl-example" data-name="label_scatter"></span>

The label transform sets `x`, `y`, `align`, and `baseline` of each label. Vega-Lite ignores these properties, and `dx`, `dy`, `angle`, `radius`, and `theta`, in the `mark` of a label and warns about them.

{:#opacity}

### Opacity of Labels

The transform hides a label that fits nowhere by setting its `opacity` to `0`. So a label's `opacity` mark property compiles to `fillOpacity` instead. If the `mark` of a label sets both, `fillOpacity` wins and Vega-Lite warns.

{:#avoid}

## What Labels Avoid

A label avoids

- every visible mark in the same view, which is the top-level layer or the facet cell that contains the labeled mark, including marks in nested layers, and
- the labels of the label channels that come before it.

The fill of an `area` mark is not avoided, because it covers most of the plot. When an area has `"line": true`, the line is a separate mark and labels avoid it. A mark with `opacity: 0` does not block labels, because the transform sees only what is drawn.

To let labels overlap a mark, set `labelObstacle` to `false` in its mark definition. This is useful for a highlight band, a selection box, or any other mark that should not push labels away.

```js
{
  "mark": {"type": "rect", "labelObstacle": false},
  ...
}
```

<span class="vl-example" data-name="label_obstacle"></span>

Labels are placed in the order of the items of the labeled mark, so earlier rows win when two labels compete for the same space.

{:#line-area}

## Labels on Lines and Areas

The first version labels `point`, `circle`, and `square` marks only. A `line` or `area` mark draws one path per series, which needs its own design for per-series labels, so `encoding.label` on these marks is dropped with a warning.

To label the points of a line or an area, add a `point` layer that carries the `label` channel. When the chart should not show markers, set the opacity of the point layer to `0`. This is an ordinary layer that you write, so you control which rows are labeled, for example with a `filter` transform.

<span class="vl-example" data-name="label_line"></span>

Labels on a multi-series line avoid the lines and the labels of all series.

<span class="vl-example" data-name="label_multi_line"></span>

For an area, labels avoid only the line of the area and each other.

<span class="vl-example" data-name="label_area"></span>

{:#requirements}

## Requirements

Labels rely on three fixes in the Vega `label` transform: [vega/vega#4383](https://github.com/vega/vega/issues/4383) (labels placed inside their item do not block later labels), [vega/vega#4384](https://github.com/vega/vega/issues/4384) (labels that fit nowhere keep undefined positions and affect the layout bounds), and [vega/vega#4385](https://github.com/vega/vega/issues/4385) (the transform does not lay labels out again when the items of the base mark move, for example after a zoom). Use a Vega version that includes them. Until then, labels can be placed incorrectly in those cases.

A label with empty text still takes space in the layout, so remove the rows that should have no label with a `filter` transform instead of blanking their text.
