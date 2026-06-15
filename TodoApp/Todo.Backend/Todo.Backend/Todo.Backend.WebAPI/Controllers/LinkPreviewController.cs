using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using System.Net;
using System.Text.RegularExpressions;

namespace Todo.Backend.WebAPI.Controllers;

[Route("api/[controller]/[action]")]
[ApiController]
[Authorize(AuthenticationSchemes = "Bearer")]
public class LinkPreviewController : ControllerBase
{
    private readonly IHttpClientFactory _factory;

    public LinkPreviewController(IHttpClientFactory factory)
        => _factory = factory;

    [HttpGet]
    public async Task<IActionResult> Preview([FromQuery] string url, CancellationToken ct)
    {
        if (string.IsNullOrWhiteSpace(url))
            return BadRequest("url is required");

        try
        {
            using var client = _factory.CreateClient();
            client.DefaultRequestHeaders.UserAgent.ParseAdd(
                "Mozilla/5.0 (compatible; StoryBoardBot/1.0)");
            client.Timeout = TimeSpan.FromSeconds(8);

            using var response = await client.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, ct);
            var contentType = response.Content.Headers.ContentType?.MediaType ?? string.Empty;

            // The link points directly at an image (not an HTML page) — show it as-is
            // instead of trying to scrape og:image meta tags from the (binary) body.
            if (contentType.StartsWith("image/", StringComparison.OrdinalIgnoreCase))
            {
                var fileName = Uri.TryCreate(url, UriKind.Absolute, out var imgUri)
                    ? System.IO.Path.GetFileName(imgUri.LocalPath)
                    : string.Empty;
                return Ok(new { title = string.IsNullOrEmpty(fileName) ? url : fileName, image = url, description = "", siteName = "", url });
            }

            var html = await response.Content.ReadAsStringAsync(ct);

            // Tries both attribute orderings that sites emit
            string GetMeta(string property)
            {
                foreach (var pattern in new[]
                {
                    $@"<meta[^>]*property=[""']{Regex.Escape(property)}[""'][^>]*content=[""']([^""']*)[""']",
                    $@"<meta[^>]*content=[""']([^""']*)[""'][^>]*property=[""']{Regex.Escape(property)}[""']",
                    $@"<meta[^>]*name=[""']{Regex.Escape(property)}[""'][^>]*content=[""']([^""']*)[""']",
                    $@"<meta[^>]*content=[""']([^""']*)[""'][^>]*name=[""']{Regex.Escape(property)}[""']",
                })
                {
                    var m = Regex.Match(html, pattern, RegexOptions.IgnoreCase);
                    if (m.Success) return WebUtility.HtmlDecode(m.Groups[1].Value.Trim());
                }
                return string.Empty;
            }

            var title = GetMeta("og:title");
            if (string.IsNullOrEmpty(title))
            {
                var t = Regex.Match(html, @"<title[^>]*>([^<]*)</title>", RegexOptions.IgnoreCase);
                title = t.Success ? WebUtility.HtmlDecode(t.Groups[1].Value.Trim()) : url;
            }

            var image       = GetMeta("og:image");
            var description = GetMeta("og:description");
            if (string.IsNullOrEmpty(description)) description = GetMeta("description");
            var siteName    = GetMeta("og:site_name");

            // Resolve relative image URL
            if (!string.IsNullOrEmpty(image) && image.StartsWith("/"))
            {
                var u = new Uri(url);
                image = $"{u.Scheme}://{u.Host}{image}";
            }

            return Ok(new { title, image, description, siteName, url });
        }
        catch (Exception ex)
        {
            // Return safe fallback so front-end still renders something
            return Ok(new { title = url, image = "", description = "", siteName = "", url, error = ex.Message });
        }
    }
}
