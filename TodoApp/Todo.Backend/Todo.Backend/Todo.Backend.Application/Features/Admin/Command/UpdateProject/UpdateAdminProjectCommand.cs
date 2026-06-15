using GenericRepository;
using MediatR;
using Todo.Backend.Domain.Enums;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.Admin.Command.UpdateProject;

public sealed record UpdateAdminProjectCommand(Guid Id, string Name, ProjectVisibility Visibility, bool IsActive)
    : IRequest<Result<string>>;

internal sealed class UpdateAdminProjectCommandHandler(
    IProjectRepository projectRepository,
    IUnitOfWork unitOfWork)
    : IRequestHandler<UpdateAdminProjectCommand, Result<string>>
{
    public async Task<Result<string>> Handle(UpdateAdminProjectCommand request, CancellationToken cancellationToken)
    {
        var project = await projectRepository.FirstOrDefaultAsync(p => p.Id == request.Id, cancellationToken);
        if (project is null)
            return Result<string>.Failure("Proje bulunamadı");

        project.Name = request.Name;
        project.Visibility = request.Visibility;
        project.IsActive = request.IsActive;

        projectRepository.Update(project);
        await unitOfWork.SaveChangesAsync(cancellationToken);

        return Result<string>.Succeed("Güncellendi");
    }
}
