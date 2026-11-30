#!/usr/bin/env python3
"""Generate branded placeholder icons for Amplience Frontend Starter content types.

Style system (matched to the branded examples, tuned per Matt's review):
  - steel blue line work #1f5e8c, round caps/joins, ~3.5px main stroke at 256
  - light periwinkle 45-degree hatching #c9d5f6, tight spacing
  - white glyphs with soft blue offset shadow #e3eafc
  - rounded landscape card centred on a square 256x256 transparent canvas
Two treatments:
  A: hatched card + white outlined glyph (content 'leaf' types)
  B: white card with steel-blue border, structural diagram inside (layout types)

Excluded (originals will be reused): media/image, slot; future: tabs, video, code block.
"""
import os
import cairosvg

DARK = "#1f5e8c"
HATCH = "#c9d5f6"
SHADOW = "#e3eafc"
OUT_SVG = "svg"
OUT_PNG = "png"

# stroke weights
SW = 2.8        # main glyph outline
SW_MED = 2.5    # connectors, secondary
SW_THIN = 2.3   # pills, small details, faint lines
SW_BLOCK = 2.2  # hatched block borders
SW_TITLE = 4.0  # bold 'title' text lines

DEFS = f"""
<defs>
  <pattern id="hatchL" patternUnits="userSpaceOnUse" width="5.5" height="5.5" patternTransform="rotate(45)">
    <rect width="5.5" height="5.5" fill="#ffffff"/>
    <line x1="0.9" y1="0" x2="0.9" y2="5.5" stroke="{HATCH}" stroke-width="1.8"/>
  </pattern>
  <pattern id="hatchD" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">
    <rect width="6" height="6" fill="#ffffff"/>
    <line x1="0.9" y1="0" x2="0.9" y2="6" stroke="{DARK}" stroke-width="1.7"/>
  </pattern>
</defs>
"""

CARD = dict(x=16, y=40, w=220, h=176, rx=18)


def svg_doc(body):
    # landscape crop around the card: 512x409 output aspect (matches originals)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 28.75 256 204.5" '
            f'fill="none" stroke-linecap="round" stroke-linejoin="round">'
            f'{DEFS}{body}</svg>')


def card_a(inner):
    c = CARD
    return (
        f'<rect x="{c["x"]+6}" y="{c["y"]+6}" width="{c["w"]}" height="{c["h"]}" rx="{c["rx"]}" fill="{SHADOW}"/>'
        f'<rect x="{c["x"]}" y="{c["y"]}" width="{c["w"]}" height="{c["h"]}" rx="{c["rx"]}" fill="url(#hatchL)"/>'
        + inner)


def card_b(inner):
    c = CARD
    return (
        f'<rect x="{c["x"]+6}" y="{c["y"]+6}" width="{c["w"]}" height="{c["h"]}" rx="{c["rx"]}" fill="{SHADOW}"/>'
        f'<rect x="{c["x"]}" y="{c["y"]}" width="{c["w"]}" height="{c["h"]}" rx="{c["rx"]}" fill="#ffffff" stroke="{DARK}" stroke-width="2.4"/>'
        + inner)


def shadowed(shape_fmt, dx=4, dy=4):
    """shape_fmt is a format string with {fill} and {stroke} and {tx},{ty}."""
    return (shape_fmt.format(fill=SHADOW, stroke="none", tx=dx, ty=dy)
            + shape_fmt.format(fill="#ffffff", stroke=DARK, tx=0, ty=0))


# The price tag glyph, factored out so content_product and the slides inside
# content_product-carousel draw the same shape — the family resemblance is the
# point, and a tweak to one is a tweak to both.
#
# Drawn in card coordinates; TAG_BBOX lets it be scaled into a smaller slot.
# Stroke widths are arguments rather than constants so a scaled copy can
# pre-divide them and still render at the intended weight.
#
# The bbox is *measured ink* — rendered extents including the stroke, not the
# path's own coordinates. Reading it off the `d` attribute understates the
# left edge by 20 units, because the tag's point sits outside its corner
# radius, which is enough to push a scaled copy through its container.
TAG_BBOX = (48, 64, 186, 203)


def tag_body(sw=SW, sw_med=SW_MED, sw_thin=SW_THIN, hole="url(#hatchL)"):
    return ('<path d="M114 66 h54 a16 16 0 0 1 16 16 v54 a9 9 0 0 1 -2.6 6.4 l-56 56 '
            'a9 9 0 0 1 -12.8 0 l-60 -60 a9 9 0 0 1 0 -12.8 l56 -56 A9 9 0 0 1 114 66 Z" '
            f'fill="{{fill}}" stroke="{{stroke}}" stroke-width="{sw}"/>'
            f'<circle cx="157" cy="93" r="11.5" fill="{hole}" stroke="{{stroke}}" stroke-width="{sw_med}"/>'
            f'<path d="M83 139 l30 30" stroke="{{stroke}}" stroke-width="{sw_thin}"/>'
            f'<path d="M99 123 l30 30" stroke="{{stroke}}" stroke-width="{sw_thin}"/>')



ICONS = {}

# ---------- Treatment A ----------

# media: mountain + sun
mountain = ('<g transform="translate({tx},{ty})">'
            '<path d="M60 174 h132 a7 7 0 0 0 5.6-11.2 L154 116 q-6-8-12 0 l-17 22 -26 -35 q-6-8 -12 0 l-32.6 60 A7 7 0 0 0 60 174 Z" '
            f'fill="{{fill}}" stroke="{{stroke}}" stroke-width="{SW}"/>'
            f'<circle cx="178" cy="94" r="12" fill="{{fill}}" stroke="{{stroke}}" stroke-width="{SW}"/>'
            '</g>')
ICONS["content_media"] = card_a(shadowed(mountain))

# slot: isometric platform with centred cross
slot = ('<g transform="translate({tx},{ty})">'
        '<path d="M126 82 L208 128 L208 140 L126 186 L44 140 L44 128 Z" fill="{fill}" stroke="{stroke}" stroke-width="' + str(SW) + '"/>'
        '<path d="M44 128 L126 174 L208 128" fill="none" stroke="{stroke}" stroke-width="' + str(SW) + '"/>'
        '<path d="M99 113 L153 143 M153 113 L99 143" fill="none" stroke="{stroke}" stroke-width="' + str(SW) + '"/>'
        '</g>')
ICONS["slots_slot"] = card_a(shadowed(slot))

# hierarchy-menu: parent node with three indented child menu-items on a trunk
hier_menu = ('<g transform="translate({tx},{ty})">'
             # trunk + elbows
             f'<path d="M76 92 v87 M76 111 h16 M76 145 h16 M76 179 h16" fill="none" stroke="{{stroke}}" stroke-width="{SW_MED}"/>'
             # parent node
             f'<rect x="64" y="58" width="92" height="32" rx="9" fill="{{fill}}" stroke="{{stroke}}" stroke-width="{SW}"/>'
             f'<circle cx="80" cy="74" r="4.5" fill="{{stroke}}"/>'
             f'<path d="M92 74 h44" stroke="{{stroke}}" stroke-width="{SW_MED}"/>'
             # child menu-items (mini versions of the hierarchy-menu-item node)
             f'<rect x="92" y="98" width="96" height="26" rx="8" fill="{{fill}}" stroke="{{stroke}}" stroke-width="{SW}"/>'
             f'<circle cx="106" cy="111" r="4" fill="{{stroke}}"/>'
             f'<path d="M117 111 h49" stroke="{{stroke}}" stroke-width="{SW_MED}"/>'
             f'<rect x="92" y="132" width="96" height="26" rx="8" fill="{{fill}}" stroke="{{stroke}}" stroke-width="{SW}"/>'
             f'<circle cx="106" cy="145" r="4" fill="{{stroke}}"/>'
             f'<path d="M117 145 h49" stroke="{{stroke}}" stroke-width="{SW_MED}"/>'
             f'<rect x="92" y="166" width="96" height="26" rx="8" fill="{{fill}}" stroke="{{stroke}}" stroke-width="{SW}"/>'
             f'<circle cx="106" cy="179" r="4" fill="{{stroke}}"/>'
             f'<path d="M117 179 h49" stroke="{{stroke}}" stroke-width="{SW_MED}"/>'
             '</g>')
ICONS["content_hierarchy-menu"] = card_a(shadowed(hier_menu))

# hierarchy-menu-item: one node hanging off a tree connector
hier_item = ('<g transform="translate({tx},{ty})">'
             f'<path d="M72 74 v96 M72 122 h24" fill="none" stroke="{{stroke}}" stroke-width="{SW_MED}"/>'
             f'<rect x="96" y="100" width="108" height="44" rx="11" fill="{{fill}}" stroke="{{stroke}}" stroke-width="{SW}"/>'
             '<circle cx="118" cy="122" r="5.5" fill="{stroke}"/>'
             f'<path d="M134 122 h48" stroke="{{stroke}}" stroke-width="{SW}"/>'
             '</g>')
ICONS["content_hierarchy-menu-item"] = card_a(shadowed(hier_item))

# rich text block (schema name markdown-block): "Tt" — bold T, italic t,
# representing formatted text (representative, like the mountain for media)
richtext = ('<g transform="translate({tx},{ty})">'
            f'<rect x="58" y="88" width="136" height="80" rx="13" fill="{{fill}}" stroke="{{stroke}}" stroke-width="{SW}"/>'
            # bold capital T
            '<path d="M76 108 h42 M97 108 v42" fill="none" stroke="{stroke}" stroke-width="7.5"/>'
            # italic lowercase t
            '<path d="M158 104 l-8.5 40 q-1.2 7 5.8 5.5" fill="none" stroke="{stroke}" stroke-width="3.5"/>'
            '<path d="M142 119 h24" fill="none" stroke="{stroke}" stroke-width="3.5"/>'
            '</g>')
ICONS["content_markdown-block"] = card_a(shadowed(richtext))

# icon-button: app-style rounded button with star
icon_button = ('<g transform="translate({tx},{ty})">'
               f'<rect x="84" y="84" width="88" height="88" rx="22" fill="{{fill}}" stroke="{{stroke}}" stroke-width="{SW}"/>'
               '<path d="M128 104 l7.6 15.4 17 2.5 -12.3 12 2.9 16.9 -15.2 -8 -15.2 8 2.9 -16.9 -12.3 -12 17 -2.5 Z" '
               f'fill="none" stroke="{{stroke}}" stroke-width="{SW_MED}"/>'
               '</g>')
ICONS["content_icon-button"] = card_a(shadowed(icon_button))

# menu-toggle-button: app-style rounded button with hamburger lines
menu_toggle_button = ('<g transform="translate({tx},{ty})">'
                      f'<rect x="84" y="84" width="88" height="88" rx="22" fill="{{fill}}" stroke="{{stroke}}" stroke-width="{SW}"/>'
                      '<path d="M106 110 h44 M106 128 h44 M106 146 h44" '
                      f'fill="none" stroke="{{stroke}}" stroke-width="{SW_MED}"/>'
                      '</g>')
ICONS["content_menu-toggle-button"] = card_a(shadowed(menu_toggle_button))

# locale-selector: a globe — meridian ellipse, polar axis, equator + parallels
locale_selector = ('<g transform="translate({tx},{ty})">'
                   f'<circle cx="128" cy="128" r="46" fill="{{fill}}" stroke="{{stroke}}" stroke-width="{SW}"/>'
                   f'<path d="M83 128 h90" fill="none" stroke="{{stroke}}" stroke-width="{SW_THIN}"/>'
                   f'<path d="M94 108 h68 M94 148 h68" fill="none" stroke="{{stroke}}" stroke-width="{SW_THIN}"/>'
                   f'<ellipse cx="128" cy="128" rx="19" ry="46" fill="none" stroke="{{stroke}}" stroke-width="{SW_THIN}"/>'
                   f'<path d="M128 82 v92" fill="none" stroke="{{stroke}}" stroke-width="{SW_THIN}"/>'
                   '</g>')
ICONS["content_locale-selector"] = card_a(shadowed(locale_selector))

# logo: circular badge with abstract diamond mark
logo = ('<g transform="translate({tx},{ty})">'
        f'<circle cx="126" cy="128" r="48" fill="{{fill}}" stroke="{{stroke}}" stroke-width="{SW}"/>'
        f'<path d="M126 102 L150 128 L126 154 L102 128 Z" fill="none" stroke="{{stroke}}" stroke-width="{SW}"/>'
        '<circle cx="126" cy="128" r="5.5" fill="{stroke}"/>'
        '</g>')
ICONS["content_logo"] = card_a(shadowed(logo))

# hero: banner with headline and CTA pill
hero = ('<g transform="translate({tx},{ty})">'
        f'<rect x="44" y="82" width="164" height="92" rx="13" fill="{{fill}}" stroke="{{stroke}}" stroke-width="{SW}"/>'
        f'<path d="M62 108 h88" stroke="{{stroke}}" stroke-width="{SW_TITLE}"/>'
        f'<path d="M62 126 h58" stroke="{{stroke}}" stroke-width="{SW_THIN}"/>'
        f'<rect x="62" y="140" width="46" height="19" rx="9.5" fill="none" stroke="{{stroke}}" stroke-width="{SW_THIN}"/>'
        '</g>')
ICONS["content_hero"] = card_a(shadowed(hero))

# media-card: vertical card, image area on top, copy + CTA below
media_card = ('<g transform="translate({tx},{ty})">'
              f'<rect x="74" y="58" width="104" height="140" rx="13" fill="{{fill}}" stroke="{{stroke}}" stroke-width="{SW}"/>'
              f'<rect x="86" y="70" width="80" height="46" rx="7" fill="url(#hatchL)" stroke="{{stroke}}" stroke-width="{SW_BLOCK}"/>'
              f'<path d="M88 134 h74" stroke="{{stroke}}" stroke-width="3.2"/>'
              f'<path d="M88 150 h58" stroke="{{stroke}}" stroke-width="{SW_THIN}"/>'
              f'<rect x="88" y="162" width="40" height="17" rx="8.5" fill="none" stroke="{{stroke}}" stroke-width="{SW_THIN}"/>'
              '</g>')
ICONS["content_media-card"] = card_a(shadowed(media_card))

# custom-css (site config): a CSS rule block — a stylesheet card with curly
# braces around a property colon, reading as `{ : }`
custom_css = ('<g transform="translate({tx},{ty})">'
              f'<rect x="64" y="82" width="128" height="92" rx="13" fill="{{fill}}" stroke="{{stroke}}" stroke-width="{SW}"/>'
              '<path d="M112 106 q-10 0 -10 11 v5 q0 6 -6 6 q6 0 6 6 v5 q0 11 10 11" '
              'fill="none" stroke="{stroke}" stroke-width="3.6"/>'
              '<path d="M144 106 q10 0 10 11 v5 q0 6 6 6 q-6 0 -6 6 v5 q0 11 -10 11" '
              'fill="none" stroke="{stroke}" stroke-width="3.6"/>'
              '<circle cx="128" cy="121" r="2.8" fill="{stroke}"/>'
              '<circle cx="128" cy="135" r="2.8" fill="{stroke}"/>'
              '</g>')
ICONS["sitestructure_custom-css"] = card_a(shadowed(custom_css))

# audiences (site config): a roster — three people, each with a name line
audiences = ('<g transform="translate({tx},{ty})">'
             f'<rect x="64" y="82" width="128" height="92" rx="13" fill="{{fill}}" stroke="{{stroke}}" stroke-width="{SW}"/>'
             + ''.join(f'<circle cx="88" cy="{y - 4}" r="4.6" fill="{{stroke}}"/>'
                       f'<path d="M80 {y + 7} q0 -7 8 -7 q8 0 8 7 Z" fill="{{stroke}}"/>'
                       f'<path d="M106 {y + 1} h{w}" stroke="{{stroke}}" stroke-width="3.2"/>'
                       for y, w in ((104, 62), (128, 48), (152, 56)))
             + '</g>')
ICONS["sitestructure_audiences"] = card_a(shadowed(audiences))

# ---------- Treatment B ----------

# page: browser chrome + hatched hero + text lines
page = (f'<circle cx="38" cy="59" r="4" fill="{DARK}"/>'
        f'<circle cx="54" cy="59" r="4" fill="{DARK}"/>'
        f'<circle cx="70" cy="59" r="4" fill="{DARK}"/>'
        f'<path d="M16 78 h220" stroke="{DARK}" stroke-width="{SW_THIN}"/>'
        f'<rect x="36" y="94" width="180" height="58" rx="9" fill="url(#hatchL)" stroke="{DARK}" stroke-width="{SW_BLOCK}"/>'
        f'<path d="M36 172 h146" stroke="{DARK}" stroke-width="{SW_MED}"/>'
        f'<path d="M36 190 h104" stroke="{HATCH}" stroke-width="{SW_MED}"/>')
ICONS["content_page"] = card_b(page)


# header: dark-hatched top band, faint body
header = (f'<path d="M20 84 v-26 a18 18 0 0 1 18-18 h176 a18 18 0 0 1 18 18 v26 Z" fill="url(#hatchD)"/>'
          f'<path d="M16 88 h220" stroke="{DARK}" stroke-width="{SW_THIN}"/>'
          f'<path d="M40 120 h160 M40 144 h176 M40 168 h132" stroke="{HATCH}" stroke-width="3.2"/>')
ICONS["content_header"] = card_b(header)

# footer: dark-hatched bottom band, faint body
footer = (f'<path d="M20 172 v26 a18 18 0 0 0 18 18 h176 a18 18 0 0 0 18-18 v-26 Z" fill="url(#hatchD)"/>'
          f'<path d="M16 168 h220" stroke="{DARK}" stroke-width="{SW_THIN}"/>'
          f'<path d="M40 72 h160 M40 96 h176 M40 120 h132" stroke="{HATCH}" stroke-width="3.2"/>')
ICONS["content_footer"] = card_b(footer)

# announcement-bar: slim dark-hatched band across the top with a message
# line and a close (x), faint page body beneath
announcement_bar = (f'<path d="M20 78 v-20 a18 18 0 0 1 18-18 h176 a18 18 0 0 1 18 18 v20 Z" fill="url(#hatchD)"/>'
                    f'<path d="M16 82 h220" stroke="{DARK}" stroke-width="{SW_THIN}"/>'
                    f'<rect x="62" y="51" width="112" height="18" rx="9" fill="#ffffff" stroke="{DARK}" stroke-width="{SW_THIN}"/>'
                    f'<path d="M80 60 h60" stroke="{DARK}" stroke-width="{SW}"/>'
                    f'<circle cx="207" cy="60" r="11" fill="#ffffff" stroke="{DARK}" stroke-width="{SW_THIN}"/>'
                    f'<path d="M202.5 55.5 l9 9 M211.5 55.5 l-9 9" stroke="{DARK}" stroke-width="{SW_THIN}"/>'
                    f'<path d="M40 116 h160 M40 140 h176 M40 164 h132" stroke="{HATCH}" stroke-width="3.2"/>')
ICONS["content_announcement-bar"] = card_b(announcement_bar)

# header-row: band with logo dot, nav lines, CTA pill
header_row = (f'<path d="M16 102 h220 M16 154 h220" stroke="{DARK}" stroke-width="{SW_THIN}"/>'
              f'<circle cx="48" cy="128" r="9" fill="{DARK}"/>'
              f'<path d="M70 128 h34 M116 128 h34" stroke="{DARK}" stroke-width="{SW}"/>'
              f'<rect x="164" y="117" width="44" height="22" rx="11" fill="none" stroke="{DARK}" stroke-width="{SW_THIN}"/>')
ICONS["content_header-row"] = card_b(header_row)

# footer-row: band with social dots and small text lines
footer_row = (f'<path d="M16 102 h220 M16 154 h220" stroke="{DARK}" stroke-width="{SW_THIN}"/>'
              f'<circle cx="58" cy="128" r="8" fill="none" stroke="{DARK}" stroke-width="{SW_THIN}"/>'
              f'<circle cx="86" cy="128" r="8" fill="none" stroke="{DARK}" stroke-width="{SW_THIN}"/>'
              f'<circle cx="114" cy="128" r="8" fill="none" stroke="{DARK}" stroke-width="{SW_THIN}"/>'
              f'<path d="M140 121 h66 M140 136 h48" stroke="{DARK}" stroke-width="{SW_MED}"/>')
ICONS["content_footer-row"] = card_b(footer_row)

# header-group: bracket enclosing grouped blocks, loose blocks either side
header_group = (f'<rect x="30" y="114" width="28" height="28" rx="6" fill="none" stroke="{HATCH}" stroke-width="{SW_THIN}"/>'
                f'<rect x="194" y="114" width="28" height="28" rx="6" fill="none" stroke="{HATCH}" stroke-width="{SW_THIN}"/>'
                f'<rect x="79" y="114" width="28" height="28" rx="6" fill="url(#hatchL)" stroke="{DARK}" stroke-width="{SW_BLOCK}"/>'
                f'<rect x="112" y="114" width="28" height="28" rx="6" fill="url(#hatchL)" stroke="{DARK}" stroke-width="{SW_BLOCK}"/>'
                f'<rect x="145" y="114" width="28" height="28" rx="6" fill="url(#hatchL)" stroke="{DARK}" stroke-width="{SW_BLOCK}"/>')
ICONS["content_header-group"] = card_b(header_group)

# columns: three equal vertical columns, all light-hatched
columns = (f'<rect x="40" y="74" width="48" height="108" rx="9" fill="url(#hatchL)" stroke="{DARK}" stroke-width="{SW_BLOCK}"/>'
           f'<rect x="102" y="74" width="48" height="108" rx="9" fill="url(#hatchL)" stroke="{DARK}" stroke-width="{SW_BLOCK}"/>'
           f'<rect x="164" y="74" width="48" height="108" rx="9" fill="url(#hatchL)" stroke="{DARK}" stroke-width="{SW_BLOCK}"/>')
ICONS["content_columns"] = card_b(columns)

# grid: 2x3 tiles, all light-hatched
def tile(x, y, dark=False):
    fill = "url(#hatchD)" if dark else "url(#hatchL)"
    return f'<rect x="{x}" y="{y}" width="52" height="52" rx="8" fill="{fill}" stroke="{DARK}" stroke-width="{SW_BLOCK}"/>'

grid = (tile(40, 70) + tile(100, 70) + tile(160, 70)
        + tile(40, 134) + tile(100, 134) + tile(160, 134))
ICONS["content_grid"] = card_b(grid)

# carousel: a row of slides running off both card edges, plus pagination dots.
# Distinguished from columns (three equal columns, fully contained) and grid
# (a contained 2x3) by the clipping: the slides are wider than the card, which
# is the whole point of a carousel and reads at small sizes without arrows.
# Two full slides, symmetric 24px slivers either side, 12px gaps throughout.
_c = CARD
CARD_CLIP = (f'<defs><clipPath id="cardClip">'
             f'<rect x="{_c["x"]}" y="{_c["y"]}" width="{_c["w"]}" height="{_c["h"]}" rx="{_c["rx"]}"/>'
             f'</clipPath></defs>')


def cslide(x):
    return (f'<rect x="{x}" y="70" width="68" height="100" rx="9" '
            f'fill="url(#hatchL)" stroke="{DARK}" stroke-width="{SW_BLOCK}"/>')


def cdot(cx, active=False):
    if active:
        return f'<circle cx="{cx}" cy="192" r="5" fill="{DARK}"/>'
    return f'<circle cx="{cx}" cy="192" r="4" fill="{HATCH}"/>'


carousel = (CARD_CLIP
            + f'<g clip-path="url(#cardClip)">'
            + cslide(-28) + cslide(52) + cslide(132) + cslide(212)
            + '</g>'
            + cdot(107, active=True) + cdot(121) + cdot(135) + cdot(149))
ICONS["content_carousel"] = card_b(carousel)

# product-carousel: the same clipped rail as the carousel, but each slide holds
# the content_product price tag over two caption lines. The clipping says
# "rail"; the tag says "products" and ties the two types together visually,
# where a generic image square would have read as any card at all.
SLIDE_W = 68
TAG_PAD = 8  # side gap, matching the caption lines' inset below


def tag_in_slide(x):
    x0, y0, x1, y1 = TAG_BBOX
    # Fit to width rather than height: the gap either side is then the thing
    # being specified, instead of whatever a chosen height happens to leave.
    s = (SLIDE_W - 2 * TAG_PAD) / (x1 - x0)
    tx = x + TAG_PAD - x0 * s
    ty = 76 - y0 * s
    # Pre-divide the strokes so scaling lands them back at their usual weight.
    body = tag_body(sw=SW_BLOCK / s, sw_med=SW_THIN / s, sw_thin=SW_THIN / s)
    return (f'<g transform="translate({tx:.2f},{ty:.2f}) scale({s:.4f})">'
            + body.format(fill="#ffffff", stroke=DARK)
            + '</g>')


def pslide(x):
    return (f'<rect x="{x}" y="66" width="68" height="108" rx="9" '
            f'fill="none" stroke="{DARK}" stroke-width="{SW_BLOCK}"/>'
            + tag_in_slide(x)
            + f'<path d="M{x + 8} 146 h52" stroke="{DARK}" stroke-width="{SW_THIN}"/>'
            + f'<path d="M{x + 8} 160 h30" stroke="{HATCH}" stroke-width="{SW_THIN}"/>')


product_carousel = (CARD_CLIP
                    + f'<g clip-path="url(#cardClip)">'
                    + pslide(-28) + pslide(52) + pslide(132) + pslide(212)
                    + '</g>'
                    + cdot(107, active=True) + cdot(121) + cdot(135) + cdot(149))
ICONS["content_product-carousel"] = card_b(product_carousel)

# product: price tag, hole punched top-right, hatched panel for the label area
product = '<g transform="translate({tx},{ty})">' + tag_body() + '</g>'
ICONS["content_product"] = card_a(shadowed(product))

# ---------- Variant wrappers (locale-content, audience-content) ----------
# One shape for the whole "conditional wrapper" family: a rounded block split by
# an S-curve into two halves of identical flat stripes, the default (pale) on the
# left and the variant (darker) on the right. A badge sits on each outer corner
# naming what the split is *by*: a globe for locale, a user silhouette for
# audience. The geometry is shared so the siblings read as a set at a glance.
VARIANT_PALE = "#d3def7"
VARIANT_DARK = "#86a8d6"
VARIANT_DEFS = (
    '<defs>'
    + ''.join(
        f'<pattern id="{pid}" patternUnits="userSpaceOnUse" width="8" height="8" patternTransform="rotate(45)">'
        f'<rect width="8" height="8" fill="#ffffff"/><rect width="3.6" height="8" fill="{col}"/></pattern>'
        for pid, col in (("stripePale", VARIANT_PALE), ("stripeDark", VARIANT_DARK)))
    + '</defs>')
VX0, VY0, VX1, VY1, VRX = 46, 68, 206, 188, 12


def globe_badge(cx, cy, r=19):
    return (f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="#ffffff" stroke="{DARK}" stroke-width="{SW_MED}"/>'
            f'<ellipse cx="{cx}" cy="{cy}" rx="{r*0.4:.1f}" ry="{r}" fill="none" stroke="{DARK}" stroke-width="{SW_THIN-0.4}"/>'
            f'<path d="M{cx-r} {cy} h{2*r}" stroke="{DARK}" stroke-width="{SW_THIN-0.4}"/>'
            f'<path d="M{cx-r*0.82:.1f} {cy-r*0.45:.1f} h{r*1.64:.1f} M{cx-r*0.82:.1f} {cy+r*0.45:.1f} h{r*1.64:.1f}" '
            f'stroke="{DARK}" stroke-width="{SW_THIN-0.8}"/>')


def user_badge(cx, cy, r=19, solid=False):
    # neutral silhouette; the two corners differ by fill (outlined vs solid), not by person
    fill, ink = (DARK, "#ffffff") if solid else ("#ffffff", DARK)
    clip = f'user_{cx}_{cy}'
    head_y = cy - r * 0.22
    return (f'<clipPath id="{clip}"><circle cx="{cx}" cy="{cy}" r="{r-1.2}"/></clipPath>'
            f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{fill}" stroke="{DARK}" stroke-width="{SW_MED}"/>'
            f'<g clip-path="url(#{clip})">'
            f'<circle cx="{cx}" cy="{head_y:.1f}" r="{r*0.34:.1f}" fill="{ink}"/>'
            f'<path d="M{cx-r*0.78:.1f} {cy+r:.1f} q0 -{r*0.62:.1f} {r*0.78:.1f} -{r*0.64:.1f} '
            f'q{r*0.78:.1f} 0 {r*0.78:.1f} {r*0.64:.1f} Z" fill="{ink}"/></g>')


def variant_split(badge_tl, badge_br):
    w, h = VX1 - VX0, VY1 - VY0
    top_x, bot_x = VX0 + 0.75 * w, VX0 + 0.25 * w   # 75% along the top, 25% along the bottom
    mid = VY0 + h * 0.5
    curve = f"C{top_x} {mid} {bot_x} {mid} {bot_x} {VY1}"            # vertical tangent at both ends
    curve_back = f"C{bot_x} {mid} {top_x} {mid} {top_x} {VY0}"
    return (VARIANT_DEFS
            + f'<clipPath id="inner"><rect x="{VX0}" y="{VY0}" width="{w}" height="{h}" rx="{VRX}"/></clipPath>'
            '<g clip-path="url(#inner)">'
            f'<path d="M{VX0} {VY0} H{top_x} {curve} H{VX0} Z" fill="url(#stripePale)"/>'
            f'<path d="M{top_x} {VY0} H{VX1} V{VY1} H{bot_x} {curve_back} Z" fill="url(#stripeDark)"/></g>'
            f'<rect x="{VX0}" y="{VY0}" width="{w}" height="{h}" rx="{VRX}" fill="none" stroke="{DARK}" stroke-width="{SW_BLOCK}"/>'
            f'<path d="M{top_x} {VY0} {curve}" fill="none" stroke="{DARK}" stroke-width="{SW_BLOCK}"/>'
            + badge_tl(VX0, VY0) + badge_br(VX1, VY1))


# locale-content: globe on each corner (default locale / the locale being served)
ICONS["content_locale-content"] = card_b(variant_split(globe_badge, globe_badge))
# audience-content: outlined user = everyone, solid user = the targeted audience.
ICONS["content_audience-content"] = card_b(variant_split(
    lambda x, y: user_badge(x, y, solid=False), lambda x, y: user_badge(x, y, solid=True)))


def sources_badge(cx, cy, r=19):
    # a stack of layers in the variant stripes' pale-to-dark shades: several data sources
    def layer(dy, fill):
        return (f'<path d="M{cx} {cy - 11 + dy} l12 6 -12 6 -12 -6 Z" '
                f'fill="{fill}" stroke="{DARK}" stroke-width="{SW_THIN - 0.3}"/>')
    return (f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="#ffffff" stroke="{DARK}" stroke-width="{SW_MED}"/>'
            + layer(10, "#ffffff") + layer(5, VARIANT_PALE) + layer(0, VARIANT_DARK))


# multi-pim-product-carousel: the product carousel unchanged, plus the variant
# family's corner badge (same spot and size as locale/audience's first badge) —
# one item that varies by context, here by product source.
ICONS["content_multi-pim-product-carousel"] = card_b(product_carousel + sources_badge(VX0, VY0))

# ---------- Aliases ----------
# Types that deliberately share an icon. Files are still written out under
# each name so every content type has an explicit png/svg pair.
ALIASES = {
    "content_blog-article": "content_page",
    "content_menu": "content_hierarchy-menu",
    "content_menu-item": "content_hierarchy-menu-item",
}
for _alias, _source in ALIASES.items():
    ICONS[_alias] = ICONS[_source]


def main():
    os.makedirs(OUT_SVG, exist_ok=True)
    os.makedirs(OUT_PNG, exist_ok=True)
    for name, body in sorted(ICONS.items()):
        doc = svg_doc(body)
        svg_path = os.path.join(OUT_SVG, f"{name}.svg")
        with open(svg_path, "w") as f:
            f.write(doc)
        cairosvg.svg2png(bytestring=doc.encode(), write_to=os.path.join(OUT_PNG, f"{name}.png"),
                         output_width=512, output_height=409)
    print(f"generated {len(ICONS)} icons")

    # contact sheet
    from PIL import Image, ImageDraw
    names = sorted(ICONS)
    cols, cw, ch = 5, 512, 409
    rows = (len(names) + cols - 1) // cols
    sheet = Image.new("RGBA", (cols * cw, rows * (ch + 28)), "#f7f9ff")
    d = ImageDraw.Draw(sheet)
    for i, n in enumerate(names):
        img = Image.open(os.path.join(OUT_PNG, f"{n}.png"))
        x, y = (i % cols) * cw, (i // cols) * (ch + 28)
        d.text((x + 16, y + 8), n.replace("content_", "").replace("slots_", ""), fill="#1f5e8c")
        sheet.paste(img, (x, y + 28), img)
    sheet = sheet.resize((sheet.width // 2, sheet.height // 2))
    sheet.save("contact_sheet.png")
    print("contact sheet written")


if __name__ == "__main__":
    main()
