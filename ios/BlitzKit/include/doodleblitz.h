// C ABI of the doodleblitz Rust static library (ios/BlitzKit/rust).
// One DoodleBlitzDoc per frame. Drive every call for a document from one serial
// queue. Coordinates are CSS pixels in the frame's own space.
#ifndef DOODLEBLITZ_H
#define DOODLEBLITZ_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

typedef struct DoodleBlitzDoc DoodleBlitzDoc;
typedef void (*DoodleBlitzWakeCallback)(size_t doc_id);

/// Called from a network thread when a pending font or image for `doc_id` arrives.
void doodleblitz_set_wake_callback(DoodleBlitzWakeCallback callback);

DoodleBlitzDoc *doodleblitz_doc_new(const char *html, const char *base_url, uint32_t width, uint32_t height, float scale);
void doodleblitz_doc_free(DoodleBlitzDoc *doc);
size_t doodleblitz_doc_id(const DoodleBlitzDoc *doc);
void doodleblitz_doc_set_html(DoodleBlitzDoc *doc, const char *html);
void doodleblitz_doc_set_viewport(DoodleBlitzDoc *doc, uint32_t width, uint32_t height, float scale);
bool doodleblitz_doc_loading(const DoodleBlitzDoc *doc);

/// Let the canvas supply its own backdrop. Defaults to white and persists across HTML changes.
void doodleblitz_doc_set_transparent(DoodleBlitzDoc *doc, bool transparent);

/// RGBA8, premultiplied alpha. Free with doodleblitz_buffer_free.
uint8_t *doodleblitz_doc_render(DoodleBlitzDoc *doc, uint32_t *out_width, uint32_t *out_height, size_t *out_len);
/// Same, with CSS animations advanced to `time` seconds.
uint8_t *doodleblitz_doc_render_at(DoodleBlitzDoc *doc, double time, uint32_t *out_width, uint32_t *out_height, size_t *out_len);
/// True when the document has running CSS animations or transitions.
bool doodleblitz_doc_is_animating(const DoodleBlitzDoc *doc);
/// Paint only the frame region (x, y, width, height in CSS px) at `scale` bitmap px per CSS px.
uint8_t *doodleblitz_doc_render_region(DoodleBlitzDoc *doc, float scale, float x, float y, float width, float height,
                                     uint32_t *out_width, uint32_t *out_height, size_t *out_len);
/// Same, with CSS animations advanced to `time` seconds.
uint8_t *doodleblitz_doc_render_region_at(DoodleBlitzDoc *doc, double time, float scale, float x, float y, float width,
                                        float height, uint32_t *out_width, uint32_t *out_height, size_t *out_len);
void doodleblitz_buffer_free(uint8_t *ptr, size_t len);

/// Node ids are opaque non-zero values; 0 means none.
uint64_t doodleblitz_doc_element_from_point(DoodleBlitzDoc *doc, float x, float y);
/// The element a tap there selects: its drawing, else the nearest element with a box.
uint64_t doodleblitz_doc_pick_from_point(DoodleBlitzDoc *doc, float x, float y);
uint64_t doodleblitz_doc_query_selector(const DoodleBlitzDoc *doc, const char *selector);
uint64_t doodleblitz_node_parent(const DoodleBlitzDoc *doc, uint64_t node);
/// out receives x, y, width, height in CSS pixels.
bool doodleblitz_node_rect(const DoodleBlitzDoc *doc, uint64_t node, float *out);
/// JSON: {id, tag, idAttr, classes, selector, text, parent, rect}. Free with doodleblitz_string_free.
char *doodleblitz_node_info(const DoodleBlitzDoc *doc, uint64_t node);
void doodleblitz_string_free(char *ptr);

#ifdef __cplusplus
}
#endif
#endif
