using Microsoft.AspNetCore.Identity;

namespace Todo.Backend.Domain.Entities;
public sealed class AppUser : IdentityUser<Guid>
{
    public string FirstName { get; set; } = string.Empty;
    public string LastName { get; set; } = string.Empty;
    public string FullName => string.Join(" ", FirstName, LastName);
    public string? Bio { get; set; }
    public string? Location { get; set; }
    public string? ProfileTags { get; set; }
    public string? CoverImageUrl { get; set; }
    public string? AvatarUrl { get; set; }
    public string? ProjectOrder { get; set; }
    public string? StarredProjectOrder { get; set; }

    /// <summary>Per-user UI theme preference (e.g. "default" / "cyberpunk"). Null → client default.</summary>
    public string? ThemeId { get; set; }
    /// <summary>Per-user light/dark choice. Null → client default.</summary>
    public bool? IsDarkTheme { get; set; }

    public string? RefreshToken { get; set; }
    public DateTime? RefreshTokenExpires { get; set; }
    public bool IsActive { get; set; } = true;
}
