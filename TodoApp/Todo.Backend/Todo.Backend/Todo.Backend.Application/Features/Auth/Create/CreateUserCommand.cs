using MediatR;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using Todo.Backend.Domain.Constants;
using Todo.Backend.Domain.Entities;
using TS.Result;

namespace Todo.Backend.Application.Features.Auth.Create;

public sealed record CreateUserCommand(
    string UserName,
    string Email,
    string FirstName,
    string LastName,
    string Password,
    bool EmailConfirmed=true ,
    bool IsActive = true
) : IRequest<Result<bool>>;

internal sealed class CreateUserCommandHandler(
    UserManager<AppUser> userManager
) : IRequestHandler<CreateUserCommand, Result<bool>>
{
    public async Task<Result<bool>> Handle(CreateUserCommand request, CancellationToken cancellationToken)
    {
        bool isUserExist = await userManager.Users
            .AnyAsync(u => u.UserName == request.UserName || u.Email == request.Email, cancellationToken);
        if (isUserExist)
        {
            return Result<bool>.Failure("This email already using.");
        }

        AppUser user = new()
        {
            UserName = request.UserName,
            Email = request.Email,
            FirstName = request.FirstName,
            LastName = request.LastName,
            EmailConfirmed=true,
            IsActive = true
        };

        var result = await userManager.CreateAsync(user, request.Password);
        if (!result.Succeeded)
        {
            return Result<bool>.Failure(string.Join(", ", result.Errors.Select(e => e.Description)));
        }

        await userManager.AddToRoleAsync(user, Roles.User);

        return Result<bool>.Succeed(true);
    }
}
