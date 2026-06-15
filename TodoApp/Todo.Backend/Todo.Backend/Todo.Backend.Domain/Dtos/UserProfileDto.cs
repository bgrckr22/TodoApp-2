namespace Todo.Backend.Domain.Dtos;

public sealed class UserProfileDto
{
    public Guid Id { get; set; }
    public string UserName { get; set; } = default!;
    public string FullName { get; set; } = default!;
    public string FirstName { get; set; } = default!;
    public string LastName { get; set; } = default!;
    public string? Bio { get; set; }
    public string? Location { get; set; }
    public List<string> Tags { get; set; } = new();
    public string? AvatarUrl { get; set; }
    public string? CoverImageUrl { get; set; }
    public DateTime CreatedDate { get; set; }

    // Stats
    public int ProjectCount { get; set; }
    public int BoardCount { get; set; }
    public int TotalStarsReceived { get; set; }
    public int FollowerCount { get; set; }
    public int FollowingCount { get; set; }

    // Caller relationship
    public bool IsOwnProfile { get; set; }
    public bool IsFollowedByMe { get; set; }
    public bool IsFollowingMe { get; set; }
}

public sealed class ActivityDayDto
{
    public DateOnly Date { get; set; }
    public int Count { get; set; }
}
