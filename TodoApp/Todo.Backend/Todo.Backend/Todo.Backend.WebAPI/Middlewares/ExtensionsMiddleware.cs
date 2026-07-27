using Todo.Backend.Domain.Constants;
using Todo.Backend.Domain.Entities;
using Microsoft.AspNetCore.Identity;

namespace Todo.Backend.WebAPI.Middlewares;

public static class ExtensionsMiddleware
{
    public static void SeedRoles(WebApplication app)
    {
        using var scoped = app.Services.CreateScope();
        var roleManager = scoped.ServiceProvider.GetRequiredService<RoleManager<IdentityRole<Guid>>>();

        foreach (var role in Roles.All)
        {
            if (!roleManager.RoleExistsAsync(role).Result)
                roleManager.CreateAsync(new IdentityRole<Guid>(role)).Wait();
        }
    }

    public static void CreateFirstUser(WebApplication app)
    {
        using var scoped = app.Services.CreateScope();
        var userManager = scoped.ServiceProvider.GetRequiredService<UserManager<AppUser>>();

        var admin = userManager.Users.FirstOrDefault(p => p.UserName == "admin");
        if (admin is null)
        {
            admin = new AppUser
            {
                UserName = "admin",
                Email = "admin@admin.com",
                FirstName = "Cafer Emre",
                LastName = "Solmaz",
                EmailConfirmed = true,
                IsActive = true,
            };

            userManager.CreateAsync(admin, "Admin123").Wait();
        }

        if (!userManager.IsInRoleAsync(admin, Roles.Admin).Result)
            userManager.AddToRoleAsync(admin, Roles.Admin).Wait();
    }

    /// <summary>Assigns the default "User" role to accounts created before the role system existed.</summary>
    public static void BackfillUserRoles(WebApplication app)
    {
        using var scoped = app.Services.CreateScope();
        var userManager = scoped.ServiceProvider.GetRequiredService<UserManager<AppUser>>();

        foreach (var user in userManager.Users.ToList())
        {
            var roles = userManager.GetRolesAsync(user).Result;
            if (roles.Count == 0)
                userManager.AddToRoleAsync(user, Roles.User).Wait();
        }
        }
    }
}

