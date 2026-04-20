using Microsoft.AspNetCore.Http;
using System.Security.Claims;
using Todo.Backend.Application.Common.Interfaces;

public sealed class UserContext : IUserContext
{
    private readonly IHttpContextAccessor _httpContextAccessor;

    public UserContext(IHttpContextAccessor httpContextAccessor)
    {
        _httpContextAccessor = httpContextAccessor;
    }

    public Guid UserId
    {
        get
        {
            var user = _httpContextAccessor.HttpContext?.User;

            var userId =
                user?.FindFirstValue(ClaimTypes.NameIdentifier)
                ?? user?.FindFirstValue("Id");

            return Guid.TryParse(userId, out var id) ? id : Guid.Empty;
        }
    }
}