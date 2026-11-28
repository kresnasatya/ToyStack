// MARK: - CommittedGeometry

enum CommittedGeometry {
    @TaskLocal static var isReading: Bool = false

    static func read<Result>(_ body: () -> Result) -> Result {
        return $isReading.withValue(true, operation: body)
    }
}
