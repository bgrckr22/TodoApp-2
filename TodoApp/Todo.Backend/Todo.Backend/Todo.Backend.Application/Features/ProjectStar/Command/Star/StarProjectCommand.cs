using GenericRepository;
using MediatR;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.ProjectStar.Command.Star;

public sealed record StarProjectCommand(Guid ProjectId) : IRequest<Result<string>>;

internal sealed class StarProjectCommandHandler(
    IProjectStarRepository starRepository,
    IProjectAccessService projectAccess,
    IUserContext userContext,
    IUnitOfWork unitOfWork
) : IRequestHandler<StarProjectCommand, Result<string>>
{
    public async Task<Result<string>> Handle(StarProjectCommand request, CancellationToken cancellationToken)
    {
        var callerId = userContext.UserId;

        var access = await projectAccess.GetAccessForProjectAsync(request.ProjectId, callerId, cancellationToken);
        if (access == ProjectAccessLevel.None)
            return Result<string>.Failure("Project not found.");

        bool alreadyStarred = await starRepository.AnyAsync(
            s => s.ProjectId == request.ProjectId && s.UserId == callerId, cancellationToken);
        if (alreadyStarred)
            return Result<string>.Failure("You have already starred this project.");

        var star = new Domain.Entities.ProjectStar
        {
            ProjectId = request.ProjectId,
            UserId = callerId
        };

        await starRepository.AddAsync(star, cancellationToken);
        await unitOfWork.SaveChangesAsync(cancellationToken);

        return Result<string>.Succeed(star.Id.ToString());
    }
}
