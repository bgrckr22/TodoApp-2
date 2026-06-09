using GenericRepository;
using MediatR;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.ProjectStar.Command.Unstar;

public sealed record UnstarProjectCommand(Guid ProjectId) : IRequest<Result<string>>;

internal sealed class UnstarProjectCommandHandler(
    IProjectStarRepository starRepository,
    IUserContext userContext,
    IUnitOfWork unitOfWork
) : IRequestHandler<UnstarProjectCommand, Result<string>>
{
    public async Task<Result<string>> Handle(UnstarProjectCommand request, CancellationToken cancellationToken)
    {
        var callerId = userContext.UserId;

        var star = await starRepository.FirstOrDefaultAsync(
            s => s.ProjectId == request.ProjectId && s.UserId == callerId, cancellationToken);

        if (star is null)
            return Result<string>.Failure("You have not starred this project.");

        starRepository.Delete(star);
        await unitOfWork.SaveChangesAsync(cancellationToken);

        return Result<string>.Succeed("Unstarred.");
    }
}
