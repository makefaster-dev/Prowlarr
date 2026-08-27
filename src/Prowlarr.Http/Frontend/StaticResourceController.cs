using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Cors;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Net.Http.Headers;
using NLog;
using Prowlarr.Http.Extensions;
using Prowlarr.Http.Frontend.Mappers;

namespace Prowlarr.Http.Frontend
{
    [Authorize(Policy="UI")]
    [ApiController]
    public class StaticResourceController : Controller
    {
        private readonly IEnumerable<IMapHttpRequestsToDisk> _requestMappers;
        private readonly Logger _logger;
        private static readonly Regex InvalidPathRegex = new(@"([\/\\]|%2f|%5c)\.\.|\.\.([\/\\]|%2f|%5c)", RegexOptions.IgnoreCase | RegexOptions.Compiled);

        public StaticResourceController(IEnumerable<IMapHttpRequestsToDisk> requestMappers,
            Logger logger)
        {
            _requestMappers = requestMappers;
            _logger = logger;
        }

        [AllowAnonymous]
        [HttpGet("login")]
        public async Task<IActionResult> LoginPage()
        {
            return await MapResource("login");
        }

        [EnableCors("AllowGet")]
        [AllowAnonymous]
        [HttpGet("/content/{**path:regex(^(?!api/).*)}")]
        public async Task<IActionResult> IndexContent([FromRoute] string path)
        {
            return await MapResource("Content/" + path);
        }

        [HttpGet("")]
        [HttpGet("/{**path:regex(^(?!api/).*)}")]
        public async Task<IActionResult> Index([FromRoute] string path)
        {
            return await MapResource(path);
        }

        private async Task<IActionResult> MapResource(string path)
        {
            path = "/" + (path ?? "");

            if (InvalidPathRegex.IsMatch(path))
            {
                return NotFound();
            }

            var mapper = _requestMappers.SingleOrDefault(m => m.CanHandle(path));

            if (mapper != null)
            {
                var precompressed = TryServePrecompressed(mapper, path);

                if (precompressed != null)
                {
                    return precompressed;
                }

                var result = await mapper.GetResponse(path);

                if (result != null)
                {
                    if ((result as FileResult)?.ContentType == "text/html")
                    {
                        // A short freshness window keeps repeat visits from
                        // re-downloading the document while still picking up
                        // new builds within a minute.
                        Response.Headers.Remove("Last-Modified");
                        Response.Headers["Cache-Control"] = "private, max-age=60";
                        Response.Headers.Remove("Expires");
                        Response.Headers.Remove("Pragma");
                    }

                    return result;
                }

                return NotFound();
            }

            _logger.Warn("Couldn't find handler for {0}", path);

            return NotFound();
        }

        // Serve a build-time precompressed sibling (.br/.gz) of a static asset
        // when the client accepts that encoding, avoiding lower-density
        // runtime compression on the hot path.
        private IActionResult TryServePrecompressed(IMapHttpRequestsToDisk mapper, string path)
        {
            var extension = Path.GetExtension(path);

            if (!extension.Equals(".js", StringComparison.OrdinalIgnoreCase) &&
                !extension.Equals(".css", StringComparison.OrdinalIgnoreCase))
            {
                return null;
            }

            var filePath = mapper.Map(path);

            if (filePath == null)
            {
                return null;
            }

            var acceptEncoding = Request.Headers.AcceptEncoding.ToString();

            foreach (var (encoding, suffix) in new[] { ("br", ".br"), ("gzip", ".gz") })
            {
                if (!Regex.IsMatch(acceptEncoding, $@"\b{encoding}\b(?!\s*;\s*q=0(\.0+)?(,|$))", RegexOptions.IgnoreCase))
                {
                    continue;
                }

                var compressedPath = filePath + suffix;

                if (!System.IO.File.Exists(compressedPath))
                {
                    continue;
                }

                Response.Headers.ContentEncoding = encoding;
                Response.Headers[HeaderNames.Vary] = "Accept-Encoding";

                var contentType = extension.Equals(".js", StringComparison.OrdinalIgnoreCase) ? "text/javascript" : "text/css";

                return PhysicalFile(compressedPath, contentType);
            }

            return null;
        }
    }
}
