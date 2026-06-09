using MediatR;
using Todo.Backend.Application.Common.Interfaces;
using Todo.Backend.Domain.Repositories;
using TS.Result;

namespace Todo.Backend.Application.Features.NodeFile.Query.GetFile;

public sealed record GetNodeFileQuery(Guid FileId) : IRequest<Result<NodeFileDownloadDto>>;

public sealed record NodeFileDownloadDto(
    Guid    Id,
    string  FileName,
    string? MimeType,
    long    FileSize,
    string  FileDataBase64   // base64 for the browser to decode
);

internal sealed class GetNodeFileQueryHandler(
    INodeFileRepository fileRepo,
    IProjectAccessService projectAccess,
    IUserContext userContext
) : IRequestHandler<GetNodeFileQuery, Result<NodeFileDownloadDto>>
{
    public async Task<Result<NodeFileDownloadDto>> Handle(
        GetNodeFileQuery  request,
        CancellationToken cancellationToken)
    {
        var file = await fileRepo.FirstOrDefaultAsync(
            f => f.Id == request.FileId && f.IsActive, cancellationToken);

        if (file is null)
            return Result<NodeFileDownloadDto>.Failure("File not found.");

        var access = await projectAccess.GetAccessForNodeAsync(file.NodeId, userContext.UserId, cancellationToken);
        if (access == ProjectAccessLevel.None)
            return Result<NodeFileDownloadDto>.Failure("File not found.");

        return Result<NodeFileDownloadDto>.Succeed(new NodeFileDownloadDto(
            file.Id,
            file.FileName,
            file.MimeType,
            file.FileSize,
            Convert.ToBase64String(file.FileData)));
    }
}
