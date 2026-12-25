import compression from 'compression'

/* Responses are sent compressed to a client that accepts it: the app's own files, and a canvas's markup, shrink to
   about a quarter. Pictures, fonts and archives are compressed already and go as they are, and so does an event
   stream, whose lines have to arrive one by one and not when a block has filled up. */
export const compressResponses = compression({
  filter: (req, res) =>
    !String(res.getHeader('content-type') ?? '').includes('text/event-stream') && compression.filter(req, res),
})
